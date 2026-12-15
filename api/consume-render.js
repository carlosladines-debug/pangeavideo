import { metric } from '@vercel/functions';
import { authenticateRequest, buildCorsHeaders, handleCorsPreflight } from './_lib/supabase-admin.js';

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

    // Ensure profile exists before atomic credit consumption
    await admin
      .from('profiles')
      .upsert(
        { id: user.id, email: user.email || '' },
        { onConflict: 'id', ignoreDuplicates: true }
      );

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
