import { metric } from '@vercel/functions';
import { authenticateRequest, buildCorsHeaders, handleCorsPreflight } from './_lib/supabase-admin.js';

export async function OPTIONS(request) {
  return handleCorsPreflight(request);
}

export async function POST(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);
  let interval = 'monthly';

  try {
    const { user, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'Inicia sesión para suscribirte' }, { status: 401, headers });
    }

    const body = await request.json().catch(() => ({}));
    interval = body?.interval === 'annual' ? 'annual' : 'monthly';
    const rawCoupon = String(body?.discountCode || '').trim().toUpperCase();

    const polarToken = process.env.POLAR_ACCESS_TOKEN;
    const apiBase = (process.env.POLAR_API_BASE || 'https://api.polar.sh/v1').replace(/\/$/, '');
    const productId =
      interval === 'annual'
        ? process.env.POLAR_PRODUCT_ID_ANNUAL
        : process.env.POLAR_PRODUCT_ID_MONTHLY;

    if (!polarToken || !productId) {
      return Response.json(
        { error: 'La pasarela Polar aún no está configurada en las variables de entorno de Vercel.' },
        { status: 503, headers }
      );
    }

    const origin =
      process.env.APP_URL ||
      'https://pangeavideo.vercel.app';

    let discountId = null;
    if (rawCoupon) {
      const searchRes = await fetch(
        `${apiBase}/discounts/?query=${encodeURIComponent(rawCoupon)}&limit=10`,
        { headers: { Authorization: `Bearer ${polarToken}` } }
      ).catch(() => null);
      if (searchRes?.ok) {
        const searchData = await searchRes.json().catch(() => ({}));
        const matched = (searchData?.items || []).find(
          (d) => String(d.code || '').toUpperCase() === rawCoupon
        );
        if (matched?.id) {
          discountId = matched.id;
        }
      }
      if (!discountId) {
        return Response.json(
          { error: `El cupón "${rawCoupon}" no es válido o ya expiró` },
          { status: 400, headers }
        );
      }
    }

    const baseOrigin = origin.replace(/\/$/, '');
    const checkoutPayload = {
      products: [productId],
      customer_email: user.email,
      success_url: `${baseOrigin}/?checkout=success`,
      return_url: `${baseOrigin}/?checkout=cancelled`,
      allow_discount_codes: true,
      metadata: {
        supabase_user_id: user.id,
        plan_interval: interval,
      },
    };
    if (discountId) {
      checkoutPayload.discount_id = discountId;
    }

    const polarRes = await fetch(`${apiBase}/checkouts/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${polarToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(checkoutPayload),
    });

    const polarData = await polarRes.json().catch(() => ({}));
    if (!polarRes.ok || !polarData?.url) {
      metric('billing.checkout_created', 1, { interval, outcome: 'polar_error' });
      return Response.json(
        { error: polarData?.detail || 'No se pudo iniciar el checkout en Polar' },
        { status: 502, headers }
      );
    }

    metric('billing.checkout_created', 1, { interval, outcome: 'success' });
    return Response.json({ url: polarData.url, checkoutId: polarData.id }, { headers });
  } catch (err) {
    console.error('[api/create-checkout] error:', err);
    metric('billing.checkout_created', 1, { interval, outcome: 'error' });
    return Response.json({ error: err?.message || 'Error al crear checkout' }, { status: 500, headers });
  } finally {
    metric('billing.checkout_latency_ms', Math.round(performance.now() - startedAt), { interval });
  }
}
