import { createHash } from 'node:crypto';
import { metric } from '@vercel/functions';
import {
  authenticateRequest,
  buildCorsHeaders,
  evaluateDeviceAccess,
  extractDeviceId,
  getMaxConcurrentDevices,
  handleCorsPreflight,
  isTesterUser,
} from './_lib/supabase-admin.js';

export async function OPTIONS(request) {
  return handleCorsPreflight(request);
}

export async function POST(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);
  try {
    const { user, admin, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json(
        { error: error || 'Debes iniciar sesión para exportar' },
        { status: 401, headers }
      );
    }

    if (isTesterUser(user)) {
      metric('renders.consumed', 1, { outcome: 'tester_allowed' });
      return Response.json(
        {
          allowed: true,
          isPro: true,
          isTester: true,
          freeRendersRemaining: 999,
        },
        { headers }
      );
    }

    // Ensure profile exists before atomic credit consumption
    await admin
      .from('profiles')
      .upsert(
        { id: user.id, email: user.email || '' },
        { onConflict: 'id', ignoreDuplicates: true }
      );

    // Enforce active device limit (1 device for Free/Monthly, 2 devices for Pro Annual)
    const deviceId = extractDeviceId(request);
    const { data: profile } = await admin
      .from('profiles')
      .select('plan, subscription_status, active_devices, free_renders_remaining')
      .eq('id', user.id)
      .maybeSingle();

    if (deviceId && profile) {
      const maxDevices = getMaxConcurrentDevices(profile.plan, profile.subscription_status === 'active');
      const deviceCheck = evaluateDeviceAccess({
        activeDevices: profile.active_devices,
        deviceId,
        maxDevices,
        register: false,
      });
      if (!deviceCheck.allowed) {
        metric('renders.consumed', 1, { outcome: 'device_limit' });
        return Response.json(
          {
            allowed: false,
            code: 'DEVICE_LIMIT_EXCEEDED',
            maxDevices,
            error:
              maxDevices === 2
                ? 'Se alcanzó el límite de 2 dispositivos simultáneos en Pro Anual. Vuelve a iniciar sesión en este equipo.'
                : 'Se inició sesión en otro dispositivo. Tu plan permite 1 dispositivo activo a la vez.',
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
    }

    // Anti-abuse lock: prevent creating multiple free accounts from the same device or IP
    const isProAccount = profile?.subscription_status === 'active';
    if (!isProAccount && Number(profile?.free_renders_remaining ?? 0) > 0) {
      const rawIp =
        request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('x-real-ip')?.trim() ||
        '';
      const trialKeys = [];
      if (deviceId) trialKeys.push(`dev:${deviceId}`);
      if (rawIp) {
        const ipHash = createHash('sha256').update(`pvs-trial:${rawIp}`).digest('hex').slice(0, 32);
        trialKeys.push(`ip:${ipHash}`);
      }
      if (trialKeys.length > 0) {
        const { data: guardData, error: guardErr } = await admin.rpc('consume_trial_device_quota', {
          p_keys: trialKeys,
          p_user_id: user.id,
          p_limit: 3,
        });
        if (guardErr) throw guardErr;
        if (!guardData?.allowed) {
          metric('renders.consumed', 1, { outcome: 'device_trial_blocked' });
          return Response.json(
            {
              allowed: false,
              isPro: false,
              remaining: 0,
              code: 'DEVICE_TRIAL_EXHAUSTED',
              error: 'Este dispositivo o red ya agotó los 3 renders gratuitos de prueba. Activa Pro para continuar.',
            },
            { status: 402, headers }
          );
        }
      }
    }

    const { data, error: rpcErr } = await admin.rpc('consume_render_credit', {
      p_user_id: user.id,
    });

    if (rpcErr) throw rpcErr;

    const allowed = Boolean(data?.allowed);
    const isPro = Boolean(data?.is_pro);
    const remaining = Number(data?.remaining ?? 0);

    metric('renders.consumed', 1, {
      outcome: allowed ? 'allowed' : 'blocked',
      tier: isPro ? 'pro' : 'trial',
    });

    if (!allowed) {
      return Response.json(
        {
          allowed: false,
          isPro: false,
          remaining: 0,
          error: 'Has completado tus 3 renders gratuitos de prueba.',
        },
        { status: 402, headers }
      );
    }

    return Response.json(
      {
        allowed: true,
        isPro,
        remaining,
        totalRenders: Number(data?.total_renders ?? 0),
      },
      { headers }
    );
  } catch (err) {
    console.error('[api/consume-render] error:', err);
    metric('renders.consumed', 1, { outcome: 'error' });
    return Response.json(
      { error: err?.message || 'Error al validar crédito de render' },
      { status: 500, headers }
    );
  } finally {
    metric('renders.consume_latency_ms', Math.round(performance.now() - startedAt));
  }
}
