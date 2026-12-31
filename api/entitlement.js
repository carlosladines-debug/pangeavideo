import { metric } from '@vercel/functions';
import {
  authenticateRequest,
  buildCorsHeaders,
  evaluateDeviceAccess,
  extractDeviceId,
  getMaxConcurrentDevices,
  handleCorsPreflight,
  isAdminUser,
  isTesterUser,
  removeDeviceFromList,
} from './_lib/supabase-admin.js';

export async function OPTIONS(request) {
  return handleCorsPreflight(request);
}

export async function GET(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);
  try {
    const { user, admin, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }

    let { data: profile, error: dbErr } = await admin
      .from('profiles')
      .select('id, email, plan, subscription_status, free_renders_remaining, total_renders, current_period_end, active_devices, updated_at, created_at')
      .eq('id', user.id)
      .maybeSingle();

    if (dbErr) throw dbErr;

    // Auto-create profile if user existed before trigger
    if (!profile) {
      const { data: created, error: insertErr } = await admin
        .from('profiles')
        .insert({
          id: user.id,
          email: user.email || '',
          plan: 'free',
          subscription_status: 'inactive',
          free_renders_remaining: 3,
          active_devices: [],
        })
        .select('id, email, plan, subscription_status, free_renders_remaining, total_renders, current_period_end, active_devices, updated_at, created_at')
        .single();
      if (insertErr) throw insertErr;
      profile = created;
    }

    const isTester = isTesterUser(user);
    const isLifetime = Boolean(user?.app_metadata?.is_lifetime);
    const isPro = profile.subscription_status === 'active' || isTester || isLifetime;
    let effectivePeriodEnd = isLifetime ? null : profile.current_period_end;
    if (isPro && !isLifetime && !effectivePeriodEnd) {
      const baseTime = new Date(profile.updated_at || profile.created_at || Date.now()).getTime();
      const days = profile.plan === 'pro_annual' ? 365 : 30;
      effectivePeriodEnd = new Date((Number.isFinite(baseTime) ? baseTime : Date.now()) + days * 86_400_000).toISOString();
      await admin
        .from('profiles')
        .update({ current_period_end: effectivePeriodEnd })
        .eq('id', user.id);
    }
    const maxDevices = getMaxConcurrentDevices(profile.plan, isPro);
    const url = new URL(request.url);
    const register = url.searchParams.get('register') === '1';
    const deviceId = extractDeviceId(request);
    const deviceCheck = evaluateDeviceAccess({
      activeDevices: profile.active_devices,
      deviceId,
      maxDevices,
      register,
    });

    if (!deviceCheck.allowed) {
      metric('entitlement.checked', 1, { outcome: 'device_limit', plan: profile.plan });
      return Response.json(
        {
          error:
            maxDevices === 2
              ? 'Tu plan Pro Anual permite hasta 2 dispositivos en simultáneo y otro equipo ocupó el lugar.'
              : 'Se inició sesión en otro dispositivo. Tu plan permite 1 dispositivo activo a la vez.',
          code: 'DEVICE_LIMIT_EXCEEDED',
          maxDevices,
        },
        { status: 409, headers }
      );
    }

    if (deviceCheck.changed) {
      await admin
        .from('profiles')
        .update({ active_devices: deviceCheck.devices, updated_at: new Date().toISOString() })
        .eq('id', user.id);
    }

    metric('entitlement.checked', 1, { outcome: 'success', plan: profile.plan });

    return Response.json(
      {
        user: { id: user.id, email: user.email },
        plan: profile.plan,
        subscriptionStatus: profile.subscription_status,
        isPro,
        isAdmin: isAdminUser(user),
        isTester,
        isLifetime,
        maxDevices,
        activeDeviceCount: deviceCheck.devices.length,
        freeRendersRemaining: profile.free_renders_remaining,
        totalRenders: profile.total_renders,
        currentPeriodEnd: effectivePeriodEnd,
      },
      { headers }
    );
  } catch (err) {
    console.error('[api/entitlement] error:', err);
    metric('entitlement.checked', 1, { outcome: 'error' });
    return Response.json(
      { error: err?.message || 'Error al consultar suscripción' },
      { status: 500, headers }
    );
  } finally {
    metric('entitlement.latency_ms', Math.round(performance.now() - startedAt));
  }
}

export async function DELETE(request) {
  const headers = buildCorsHeaders(request);
  try {
    const { user, admin, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    const deviceId = extractDeviceId(request);
    if (deviceId) {
      const { data: profile } = await admin
        .from('profiles')
        .select('active_devices')
        .eq('id', user.id)
        .maybeSingle();
      if (profile) {
        const nextDevices = removeDeviceFromList(profile.active_devices, deviceId);
        await admin
          .from('profiles')
          .update({ active_devices: nextDevices, updated_at: new Date().toISOString() })
          .eq('id', user.id);
      }
    }
    return Response.json({ ok: true }, { headers });
  } catch (err) {
    return Response.json({ error: err?.message || 'Error al liberar dispositivo' }, { status: 500, headers });
  }
}
