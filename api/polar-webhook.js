import { metric } from '@vercel/functions';
import { computeStackedPeriodEnd, getSupabaseAdmin, verifyPolarWebhookSignature } from './_lib/supabase-admin.js';

export async function POST(request) {
  const startedAt = performance.now();
  let eventType = 'unknown';

  try {
    const rawBody = await request.text();
    const secret = process.env.POLAR_WEBHOOK_SECRET;

    const valid = verifyPolarWebhookSignature({
      rawBody,
      webhookId: request.headers.get('webhook-id'),
      webhookTimestamp: request.headers.get('webhook-timestamp'),
      webhookSignature: request.headers.get('webhook-signature'),
      secret,
    });

    if (!valid) {
      metric('billing.webhook', 1, { event_type: 'invalid_sig', outcome: 'rejected' });
      return Response.json({ error: 'Firma de webhook Polar inválida' }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    eventType = String(payload?.type || 'unknown');
    const data = payload?.data || {};

    const metadata = data.metadata || {};
    const userId = metadata.supabase_user_id || null;
    const customerEmail = data.customer?.email || data.user?.email || data.customer_email || null;
    const productId = data.product_id || data.product?.id || null;
    const isAnnual =
      metadata.plan_interval === 'annual' ||
      (process.env.POLAR_PRODUCT_ID_ANNUAL && productId === process.env.POLAR_PRODUCT_ID_ANNUAL);

    const admin = getSupabaseAdmin();

    // Locate target profile by Supabase user_id first, then fallback to email
    let targetId = userId;
    if (!targetId && customerEmail) {
      const { data: found } = await admin
        .from('profiles')
        .select('id')
        .ilike('email', customerEmail)
        .maybeSingle();
      targetId = found?.id || null;
    }

    if (!targetId) {
      metric('billing.webhook', 1, { event_type: eventType, outcome: 'user_not_found' });
      return Response.json({ received: true, matched: false });
    }

    const activeEvents = new Set([
      'subscription.created',
      'subscription.active',
      'subscription.updated',
      'order.paid',
    ]);
    const revokedEvents = new Set(['subscription.revoked']);
    const canceledEvents = new Set(['subscription.canceled']);

    if (activeEvents.has(eventType)) {
      const status = data.status === 'canceled' ? 'canceled' : data.status === 'past_due' ? 'past_due' : 'active';
      const fallbackDays = isAnnual ? 365 : 30;
      const newPlan = status === 'active' ? (isAnnual ? 'pro_annual' : 'pro_monthly') : 'free';
      const rawPeriodEnd =
        data.current_period_end ||
        data.subscription?.current_period_end ||
        data.ends_at ||
        (status === 'active' ? new Date(Date.now() + fallbackDays * 86_400_000).toISOString() : null);
      const { data: prevProf } = await admin
        .from('profiles')
        .select('plan, current_period_end')
        .eq('id', targetId)
        .maybeSingle();
      const resolvedPeriodEnd =
        status === 'active'
          ? computeStackedPeriodEnd({
              existingPlan: prevProf?.plan || 'free',
              existingPeriodEnd: prevProf?.current_period_end || null,
              newPlan,
              incomingPeriodEnd: rawPeriodEnd,
            })
          : rawPeriodEnd;
      await admin
        .from('profiles')
        .update({
          plan: newPlan,
          subscription_status: status,
          polar_customer_id: data.customer_id || data.customer?.id || null,
          polar_subscription_id: data.subscription_id || data.id || null,
          current_period_end: resolvedPeriodEnd,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId);
    } else if (canceledEvents.has(eventType)) {
      await admin
        .from('profiles')
        .update({
          subscription_status: 'canceled',
          current_period_end: data.current_period_end || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId);
    } else if (revokedEvents.has(eventType)) {
      await admin
        .from('profiles')
        .update({
          plan: 'free',
          subscription_status: 'inactive',
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId);
    }

    metric('billing.webhook', 1, { event_type: eventType, outcome: 'success' });
    return Response.json({ received: true, matched: true });
  } catch (err) {
    metric('billing.webhook', 1, { event_type: eventType, outcome: 'error' });
    return Response.json({ error: err?.message || 'Error procesando webhook' }, { status: 500 });
  } finally {
    metric('billing.webhook_latency_ms', Math.round(performance.now() - startedAt), { event_type: eventType });
  }
}
