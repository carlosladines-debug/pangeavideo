import { metric } from '@vercel/functions';
import { authenticateRequest, buildCorsHeaders, handleCorsPreflight, isAdminUser } from './_lib/supabase-admin.js';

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
      .select('id, email, plan, subscription_status, free_renders_remaining, total_renders, current_period_end')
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
        })
        .select('id, email, plan, subscription_status, free_renders_remaining, total_renders, current_period_end')
        .single();
      if (insertErr) throw insertErr;
      profile = created;
    }

    const isPro = profile.subscription_status === 'active';
    metric('entitlement.checked', 1, { outcome: 'success', plan: profile.plan });

    return Response.json(
      {
        user: { id: user.id, email: user.email },
        plan: profile.plan,
        subscriptionStatus: profile.subscription_status,
        isPro,
        isAdmin: isAdminUser(user),
        freeRendersRemaining: profile.free_renders_remaining,
        totalRenders: profile.total_renders,
        currentPeriodEnd: profile.current_period_end,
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
