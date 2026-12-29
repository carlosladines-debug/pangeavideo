import {
  authenticateRequest,
  buildCorsHeaders,
  handleCorsPreflight,
  isAdminUser,
  isTesterUser,
} from './_lib/supabase-admin.js';

function getPolarConfig() {
  return {
    token: process.env.POLAR_ACCESS_TOKEN || '',
    apiBase: (process.env.POLAR_API_BASE || 'https://api.polar.sh/v1').replace(/\/$/, ''),
  };
}

const GIFTED_EMAILS = new Set(['camilafernandezorellana1@gmail.com']);

function isGiftedAccount(email, userObj = null) {
  const norm = String(email || '').trim().toLowerCase();
  if (norm && GIFTED_EMAILS.has(norm)) return true;
  if (userObj?.app_metadata?.is_gift || userObj?.app_metadata?.gift) return true;
  return false;
}

export async function OPTIONS(request) {
  return handleCorsPreflight(request);
}

export async function GET(request) {
  const headers = buildCorsHeaders(request);
  try {
    const { user, admin, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    if (!isAdminUser(user)) {
      return Response.json({ error: 'Acceso restringido al administrador' }, { status: 403, headers });
    }

    const [{ data: usersData, error: listErr }, { data: profilesData }] = await Promise.all([
      admin.auth.admin.listUsers({ perPage: 200 }),
      admin
        .from('profiles')
        .select('id, email, plan, subscription_status, current_period_end, updated_at')
        .order('updated_at', { ascending: false })
        .limit(200),
    ]);
    if (listErr) throw listErr;

    const users = usersData?.users || [];
    const profiles = profilesData || [];
    const userByEmail = new Map(users.map((u) => [String(u.email || '').trim().toLowerCase(), u]));
    const events = [];

    for (const u of users) {
      const isTester = isTesterUser(u);
      const isGift = isGiftedAccount(u.email, u);
      events.push({
        id: `usr_${u.id}`,
        ts: u.created_at,
        type: isTester ? 'tester' : isGift ? 'gift' : 'signup',
        email: u.email || 'sin-correo',
        plan: isTester ? 'tester' : isGift ? 'gift' : 'free',
        amountUsd: 0,
        message: isTester
          ? `Cuenta Tester habilitada: ${u.email}`
          : isGift
            ? `Cuenta VIP / Regalo registrada: ${u.email}`
            : `Nueva cuenta creada: ${u.email}`,
      });
    }

    // Fetch real Polar orders if token is configured
    let polarOrdersLoaded = false;
    const { token, apiBase } = getPolarConfig();
    if (token) {
      try {
        const res = await fetch(`${apiBase}/orders/?limit=100`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const polarData = await res.json().catch(() => ({}));
          const orders = polarData?.items || [];
          polarOrdersLoaded = true;
          for (const ord of orders) {
            const amtCents = Number(ord.total_amount ?? ord.amount ?? 0);
            const rawUsd = Number((amtCents / 100).toFixed(2));
            const email = ord.customer?.email || ord.user?.email || 'cliente@polar';
            const prodName = ord.product?.name || '';
            const isAnnual = /anual|annual|year/i.test(prodName) || rawUsd >= 25;
            const plan = isAnnual ? 'pro_annual' : 'pro_monthly';
            const isGift = isGiftedAccount(email, userByEmail.get(String(email).trim().toLowerCase()));
            events.push({
              id: `ord_${ord.id}`,
              ts: ord.created_at,
              type: isGift ? 'gift' : 'payment',
              email,
              plan,
              amountUsd: isGift ? 0 : rawUsd,
              message: isGift
                ? `Regalo (${isAnnual ? 'PRO Anual' : 'PRO Mensual'}): ${email} · $0.00 (no suma a ingresos)`
                : `Pago Polar confirmado (${isAnnual ? 'PRO Anual' : 'PRO Mensual'}): ${email} +$${rawUsd.toFixed(2)}`,
            });
          }
        }
      } catch {}
    }

    // Fallback to active profiles if Polar orders endpoint didn't return items
    if (!polarOrdersLoaded) {
      const testerIds = new Set(users.filter((u) => isTesterUser(u)).map((u) => u.id));
      for (const p of profiles) {
        if (testerIds.has(p.id) || isAdminUser({ email: p.email })) continue;
        if (p.subscription_status === 'active' && (p.plan === 'pro_annual' || p.plan === 'pro_monthly')) {
          const isAnnual = p.plan === 'pro_annual';
          const isGift = isGiftedAccount(p.email, userByEmail.get(String(p.email || '').trim().toLowerCase()));
          const amountUsd = isGift ? 0 : isAnnual ? 39.99 : 4.99;
          events.push({
            id: `prof_${p.id}`,
            ts: p.updated_at || new Date().toISOString(),
            type: isGift ? 'gift' : 'payment',
            email: p.email || 'usuario',
            plan: p.plan,
            amountUsd,
            message: isGift
              ? `Regalo activo (${isAnnual ? 'PRO Anual' : 'PRO Mensual'}): ${p.email} · $0.00 (no suma a ingresos)`
              : `Membresía activa (${isAnnual ? 'PRO Anual' : 'PRO Mensual'}): ${p.email} +$${amountUsd.toFixed(2)}`,
          });
        } else if (p.subscription_status === 'canceled') {
          events.push({
            id: `canc_${p.id}`,
            ts: p.updated_at || new Date().toISOString(),
            type: 'cancel',
            email: p.email || 'usuario',
            plan: p.plan || 'free',
            amountUsd: 0,
            message: `Suscripción cancelada: ${p.email}`,
          });
        }
      }
    }

    events.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfWeek = startOfDay - 6 * 86_400_000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let todayUsd = 0;
    let weekUsd = 0;
    let monthUsd = 0;
    let totalUsd = 0;
    for (const ev of events) {
      if (ev.type !== 'payment' || !ev.amountUsd) continue;
      const t = new Date(ev.ts).getTime();
      totalUsd += ev.amountUsd;
      if (t >= startOfMonth) monthUsd += ev.amountUsd;
      if (t >= startOfWeek) weekUsd += ev.amountUsd;
      if (t >= startOfDay) todayUsd += ev.amountUsd;
    }

    const activePro = profiles.filter(
      (p) => p.subscription_status === 'active' && (p.plan === 'pro_annual' || p.plan === 'pro_monthly')
    ).length;

    return Response.json(
      {
        summary: {
          todayUsd: Number(todayUsd.toFixed(2)),
          weekUsd: Number(weekUsd.toFixed(2)),
          monthUsd: Number(monthUsd.toFixed(2)),
          totalUsd: Number(totalUsd.toFixed(2)),
          totalUsers: users.length,
          activePro,
          source: polarOrdersLoaded ? 'polar+supabase' : 'supabase',
        },
        events: events.slice(0, 120),
      },
      { headers }
    );
  } catch (err) {
    return Response.json({ error: err?.message || 'Error al cargar finanzas' }, { status: 500, headers });
  }
}
