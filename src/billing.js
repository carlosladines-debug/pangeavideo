import { createClient } from '@supabase/supabase-js';

export const TRIAL_RENDER_LIMIT = 3;
export const PRICING_PLANS = {
  monthly: {
    id: 'monthly',
    name: 'Pro Mensual',
    priceUsd: 4.99,
    periodLabel: '/ mes',
    badge: 'Flexible',
  },
  annual: {
    id: 'annual',
    name: 'Pro Anual',
    priceUsd: 39.99,
    monthlyEquivalent: 3.33,
    savingsPercent: 33,
    periodLabel: '/ año',
    badge: 'Mejor valor · Ahorra 33%',
  },
};

const LOCAL_DEMO_CREDITS_KEY = 'pangea_local_demo_renders_v1';
const DEVICE_ID_KEY = 'pangea_device_id_v1';

function getOrCreateDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'dev_ephemeral';
  }
}

const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';
const DEFAULT_CLOUD_API_BASE = 'https://pangeavideo.vercel.app';
const CONFIGURED_API_BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

function isDesktopTauri() {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

function isLocalDevHost() {
  return (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  );
}

function resolveApiUrl(path) {
  if (isDesktopTauri() || (isLocalDevHost() && CONFIGURED_API_BASE)) {
    return `${CONFIGURED_API_BASE || DEFAULT_CLOUD_API_BASE}${path}`;
  }
  return path;
}

function resolveBetaApiUrl(path) {
  if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/beta')) {
    return `/beta${path}`;
  }
  return resolveApiUrl(path);
}

export function isCloudAuthConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getLocalDemoRemaining() {
  try {
    const raw = localStorage.getItem(LOCAL_DEMO_CREDITS_KEY);
    if (raw === null) return TRIAL_RENDER_LIMIT;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 0 ? Math.min(TRIAL_RENDER_LIMIT, n) : TRIAL_RENDER_LIMIT;
  } catch {
    return TRIAL_RENDER_LIMIT;
  }
}

function setLocalDemoRemaining(n) {
  const safe = Math.max(0, Math.min(TRIAL_RENDER_LIMIT, Math.floor(n)));
  try {
    localStorage.setItem(LOCAL_DEMO_CREDITS_KEY, String(safe));
  } catch {
    // Ignore storage errors
  }
  return safe;
}

export function createBillingManager({ onChange, onRequireAuth, onRequireUpgrade, onToast }) {
  const cloudEnabled = isCloudAuthConfigured();
  const supabase = cloudEnabled
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

  let state = {
    cloudEnabled,
    loading: cloudEnabled,
    user: null,
    accessToken: null,
    isPro: false,
    isAdmin: false,
    isTester: false,
    isLifetime: false,
    plan: 'free',
    subscriptionStatus: 'inactive',
    currentPeriodEnd: null,
    freeRendersRemaining: cloudEnabled ? TRIAL_RENDER_LIMIT : getLocalDemoRemaining(),
    totalRenders: 0,
  };

  function emit() {
    if (onChange) onChange({ ...state });
  }

  async function handleDeviceLimitExceeded(message) {
    try {
      if (supabase) {
        await supabase.auth.signOut({ scope: 'local' });
      }
    } catch {
      // ignore local signout errors
    }
    state.user = null;
    state.accessToken = null;
    state.isPro = false;
    state.isAdmin = false;
    state.isTester = false;
    state.isLifetime = false;
    state.plan = 'free';
    state.subscriptionStatus = 'inactive';
    state.currentPeriodEnd = null;
    state.loading = false;
    emit();
    if (onToast) {
      onToast(
        message ||
          'Se inició sesión en otro dispositivo. Tu plan permite 1 dispositivo activo (2 en Pro Anual).'
      );
    }
  }

  async function refreshEntitlement({ registerDevice = false } = {}) {
    if (!cloudEnabled || !state.accessToken) {
      state.loading = false;
      emit();
      return state;
    }

    try {
      const path = registerDevice ? '/api/entitlement?register=1' : '/api/entitlement';
      const res = await fetch(resolveApiUrl(path), {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${state.accessToken}`,
          'X-Pangea-Device-Id': getOrCreateDeviceId(),
        },
      });
      if (res.status === 409) {
        const errBody = await res.json().catch(() => ({}));
        await handleDeviceLimitExceeded(errBody.error);
        return state;
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'No se pudo consultar el estado de tu cuenta');
      }
      const data = await res.json();
      state.isPro = Boolean(data.isPro);
      state.isAdmin = Boolean(data.isAdmin || state.user?.app_metadata?.role === 'admin' || state.user?.app_metadata?.is_admin === true);
      state.isTester = Boolean(data.isTester || state.user?.app_metadata?.role === 'tester' || state.user?.app_metadata?.is_tester === true);
      state.isLifetime = Boolean(data.isLifetime || state.user?.app_metadata?.is_lifetime === true);
      if (state.isTester || state.isLifetime) state.isPro = true;
      state.plan = data.plan || 'free';
      state.subscriptionStatus = data.subscriptionStatus || 'inactive';
      state.currentPeriodEnd = data.currentPeriodEnd || null;
      state.freeRendersRemaining = Number(data.freeRendersRemaining ?? 0);
      state.totalRenders = Number(data.totalRenders ?? 0);
    } catch (err) {
      console.warn('Entitlement refresh failed:', err);
      // Fallback: read own profile directly via Supabase RLS SELECT policy
      if (supabase && state.user?.id) {
        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('plan, subscription_status, free_renders_remaining, total_renders, current_period_end')
            .eq('id', state.user.id)
            .maybeSingle();
          if (profile) {
            state.isPro = profile.subscription_status === 'active';
            state.plan = profile.plan || 'free';
            state.subscriptionStatus = profile.subscription_status || 'inactive';
            state.currentPeriodEnd = profile.current_period_end || null;
            state.freeRendersRemaining = Number(profile.free_renders_remaining ?? 0);
            state.totalRenders = Number(profile.total_renders ?? 0);
          }
        } catch {
          // Ignore fallback errors
        }
      }
    } finally {
      state.loading = false;
      emit();
    }
    return state;
  }

  async function init() {
    if (!cloudEnabled || !supabase) {
      state.loading = false;
      emit();
      return;
    }

    const { data } = await supabase.auth.getSession();
    if (data?.session) {
      state.user = data.session.user;
      state.accessToken = data.session.access_token;
      await refreshEntitlement();
    } else {
      state.loading = false;
      emit();
    }

    supabase.auth.onAuthStateChange(async (event, session) => {
      state.user = session?.user || null;
      state.accessToken = session?.access_token || null;
      if (state.accessToken) {
        await refreshEntitlement({ registerDevice: event === 'SIGNED_IN' });
      } else {
        state.isPro = false;
        state.isAdmin = false;
        state.isTester = false;
        state.isLifetime = false;
        state.plan = 'free';
        state.subscriptionStatus = 'inactive';
        state.freeRendersRemaining = TRIAL_RENDER_LIMIT;
        emit();
      }
    });

    // Auto-refresh entitlement & enforce device slot when user returns to app window
    window.addEventListener('focus', () => {
      if (state.accessToken) {
        refreshEntitlement();
      }
    });

    // Detect return from Polar Checkout
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get('checkout');
    if (checkoutState === 'cancelled') {
      params.delete('checkout');
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', cleanUrl);
    } else if (checkoutState === 'success') {
      params.delete('checkout');
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', cleanUrl);
      if (onToast) onToast('Pago recibido · activando tu membresía Pangea Pro…');
      // Poll briefly in case webhook arrives 1–2s after redirect
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        await refreshEntitlement();
        if (state.isPro) {
          if (onToast) onToast('¡Bienvenido a Pangea Pro! Renders ilimitados desbloqueados.');
          break;
        }
      }
    }
  }

  async function signInWithEmail(email, password) {
    if (!supabase) {
      throw new Error('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en Vercel para activar el login real.');
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function signUpWithEmail(email, password) {
    if (!supabase) {
      throw new Error('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en Vercel para activar el registro real.');
    }
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    return data;
  }

  async function signInWithGoogle() {
    if (!supabase) {
      throw new Error('Configura Supabase en Vercel para activar Google Login.');
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  async function signOut() {
    if (cloudEnabled && state.accessToken) {
      try {
        await fetch(resolveApiUrl('/api/entitlement'), {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${state.accessToken}`,
            'X-Pangea-Device-Id': getOrCreateDeviceId(),
          },
        });
      } catch {
        // ignore release error
      }
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    state.user = null;
    state.accessToken = null;
    state.isPro = false;
    state.isAdmin = false;
    state.isTester = false;
    state.isLifetime = false;
    state.plan = 'free';
    state.subscriptionStatus = 'inactive';
    emit();
  }

  /**
   * Checks & consumes 1 render credit (or allows unlimited if Pro) BEFORE exporting.
   * Returns true if export is permitted, false if user must sign in or upgrade.
   */
  async function requestRenderPermission() {
    // Local preview mode (before connecting Supabase env vars)
    if (!cloudEnabled) {
      if (state.freeRendersRemaining <= 0) {
        if (onRequireUpgrade) onRequireUpgrade();
        return false;
      }
      state.freeRendersRemaining = setLocalDemoRemaining(state.freeRendersRemaining - 1);
      state.totalRenders += 1;
      emit();
      return true;
    }

    if (!state.user || !state.accessToken) {
      if (onRequireAuth) {
        onRequireAuth('Crea tu cuenta gratis para activar tus 3 renders completos de prueba.');
      }
      return false;
    }

    const res = await fetch(resolveApiUrl('/api/consume-render'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${state.accessToken}`,
        'X-Pangea-Device-Id': getOrCreateDeviceId(),
      },
    });
    const data = await res.json().catch(() => ({}));

    if (res.status === 409) {
      await handleDeviceLimitExceeded(data.error);
      return false;
    }

    if (res.status === 401) {
      if (onRequireAuth) onRequireAuth('Tu sesión expiró; vuelve a iniciar sesión para exportar.');
      return false;
    }

    if (res.status === 402 || !data.allowed) {
      state.freeRendersRemaining = 0;
      state.isPro = false;
      emit();
      if (onRequireUpgrade) onRequireUpgrade();
      return false;
    }

    if (!res.ok) {
      throw new Error(data.error || 'No se pudo validar tu crédito de render');
    }

    state.isPro = Boolean(data.isPro);
    state.freeRendersRemaining = Number(data.remaining ?? state.freeRendersRemaining);
    state.totalRenders = Number(data.totalRenders ?? state.totalRenders);
    emit();
    return true;
  }

  async function startPolarCheckout(interval = 'annual', discountCode = '') {
    if (!cloudEnabled) {
      if (onToast) {
        onToast('Modo vista previa local: sube a Vercel con tus claves de Supabase y Polar para procesar pagos reales.');
      }
      return;
    }

    if (!state.user || !state.accessToken) {
      if (onRequireAuth) onRequireAuth('Inicia sesión primero para vincular tu membresía Pro a tu cuenta.');
      return;
    }

    const res = await fetch(resolveApiUrl('/api/create-checkout'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${state.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        interval,
        discountCode: String(discountCode || '').trim().toUpperCase(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'No se pudo abrir el checkout de Polar');
    }
    if (isDesktopTauri()) {
      const opened = window.open(data.url, '_blank', 'noopener');
      if (!opened) window.location.href = data.url;
      if (onToast) onToast('Completa el pago en Polar y vuelve a esta ventana para activar ★ PRO automáticamente');
    } else {
      window.location.href = data.url;
    }
  }

  async function listAdminCoupons() {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveApiUrl('/api/discounts'), {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${state.accessToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los cupones');
    return data.discounts || [];
  }

  async function createAdminCoupon({
    code,
    percentOff,
    duration = 'once',
    durationInMonths = null,
    maxRedemptions = null,
    endsAt = null,
  }) {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveApiUrl('/api/discounts'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${state.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code, percentOff, duration, durationInMonths, maxRedemptions, endsAt }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo crear el cupón');
    return data.discount;
  }

  async function deleteAdminCoupon(id) {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveApiUrl(`/api/discounts?id=${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${state.accessToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo eliminar el cupón');
    return true;
  }

  async function listAdminTesters() {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveBetaApiUrl('/api/admin-testers'), {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${state.accessToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los testeadores');
    return data.testers || [];
  }

  async function createAdminTester({ email, password }) {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveBetaApiUrl('/api/admin-testers'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${state.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo crear la cuenta tester');
    return data.tester;
  }

  async function revokeAdminTester(id) {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveBetaApiUrl(`/api/admin-testers?id=${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${state.accessToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo revocar el tester');
    return true;
  }

  async function listAdminFinance() {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveBetaApiUrl('/api/admin-finance'), {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${state.accessToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudieron cargar las finanzas');
    return data;
  }

  async function listAdminMemberships(query = '') {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    const res = await fetch(resolveBetaApiUrl(`/api/admin-memberships${qs}`), {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${state.accessToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudieron cargar las cuentas');
    return data.members || [];
  }

  async function grantAdminMembership({ userId = '', email = '', grant = 'monthly' }) {
    if (!state.accessToken) throw new Error('Inicia sesión primero');
    const res = await fetch(resolveBetaApiUrl('/api/admin-memberships'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${state.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userId, email, grant }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo otorgar la membresía');
    return data.member;
  }

  function resetLocalDemoTrial() {
    if (cloudEnabled) return;
    state.freeRendersRemaining = setLocalDemoRemaining(TRIAL_RENDER_LIMIT);
    emit();
  }

  return {
    init,
    getState: () => ({ ...state }),
    refreshEntitlement,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signOut,
    requestRenderPermission,
    startPolarCheckout,
    listAdminCoupons,
    createAdminCoupon,
    deleteAdminCoupon,
    listAdminTesters,
    createAdminTester,
    revokeAdminTester,
    listAdminFinance,
    listAdminMemberships,
    grantAdminMembership,
    resetLocalDemoTrial,
  };
}
