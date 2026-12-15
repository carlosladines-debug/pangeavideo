import { metric } from '@vercel/functions';
import {
  authenticateRequest,
  buildCorsHeaders,
  handleCorsPreflight,
  isAdminUser,
} from './_lib/supabase-admin.js';

function getPolarConfig() {
  return {
    token: process.env.POLAR_ACCESS_TOKEN || '',
    apiBase: (process.env.POLAR_API_BASE || 'https://api.polar.sh/v1').replace(/\/$/, ''),
  };
}

export async function OPTIONS(request) {
  return handleCorsPreflight(request);
}

export async function GET(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);

  try {
    const { user, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    if (!isAdminUser(user)) {
      return Response.json({ error: 'Acceso restringido al administrador' }, { status: 403, headers });
    }

    const { token, apiBase } = getPolarConfig();
    if (!token) {
      return Response.json({ error: 'Falta POLAR_ACCESS_TOKEN en Vercel' }, { status: 503, headers });
    }

    const res = await fetch(`${apiBase}/discounts/?limit=50`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      metric('billing.discounts_listed', 1, { outcome: 'polar_error' });
      const msg =
        res.status === 403 || res.status === 401
          ? 'Tu token de Polar necesita el permiso "discounts:read" y "discounts:write" (Settings → Developers → Tokens).'
          : data?.detail || 'No se pudieron listar los cupones en Polar';
      return Response.json({ error: msg }, { status: 502, headers });
    }

    const discounts = (data?.items || []).map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      type: d.type,
      percentOff: d.type === 'percentage' ? Math.round((Number(d.basis_points) || 0) / 100) : null,
      amountOff: d.type === 'fixed' ? (Number(d.amount) || 0) / 100 : null,
      duration: d.duration,
      durationInMonths: d.duration_in_months || null,
      endsAt: d.ends_at || null,
      redemptionsCount: d.redemptions_count || 0,
      maxRedemptions: d.max_redemptions || null,
      createdAt: d.created_at,
    }));

    metric('billing.discounts_listed', 1, { outcome: 'success' });
    return Response.json({ discounts }, { headers });
  } catch (err) {
    metric('billing.discounts_listed', 1, { outcome: 'error' });
    return Response.json({ error: err?.message || 'Error al consultar cupones' }, { status: 500, headers });
  } finally {
    metric('billing.discounts_latency_ms', Math.round(performance.now() - startedAt), { op: 'list' });
  }
}

export async function POST(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);

  try {
    const { user, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    if (!isAdminUser(user)) {
      return Response.json({ error: 'Solo el administrador puede generar cupones' }, { status: 403, headers });
    }

    const body = await request.json().catch(() => ({}));
    const rawCode = String(body?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const percentOff = Math.round(Number(body?.percentOff) || 0);
    const duration = ['once', 'repeating', 'forever'].includes(body?.duration) ? body.duration : 'once';
    const durationInMonths =
      duration === 'repeating' && body?.durationInMonths
        ? Math.max(1, Math.min(36, Math.round(Number(body.durationInMonths))))
        : null;
    const maxRedemptions = body?.maxRedemptions
      ? Math.max(1, Math.min(10000, Math.round(Number(body.maxRedemptions))))
      : null;
    const endsAtRaw = body?.endsAt ? new Date(String(body.endsAt)) : null;
    const endsAt = endsAtRaw && !Number.isNaN(endsAtRaw.getTime()) ? endsAtRaw.toISOString() : null;

    if (!rawCode || rawCode.length < 3 || rawCode.length > 24) {
      return Response.json(
        { error: 'El código debe tener entre 3 y 24 caracteres (letras o números)' },
        { status: 400, headers }
      );
    }
    if (percentOff < 5 || percentOff > 100) {
      return Response.json(
        { error: 'El descuento debe estar entre 5% y 100%' },
        { status: 400, headers }
      );
    }

    const { token, apiBase } = getPolarConfig();
    if (!token) {
      return Response.json({ error: 'Falta POLAR_ACCESS_TOKEN en Vercel' }, { status: 503, headers });
    }

    const payload = {
      name: String(body?.name || `Cupón ${rawCode} (${percentOff}%)`).slice(0, 60),
      code: rawCode,
      type: 'percentage',
      basis_points: percentOff * 100,
      duration,
    };
    if (durationInMonths) {
      payload.duration_in_months = durationInMonths;
    }
    if (maxRedemptions) {
      payload.max_redemptions = maxRedemptions;
    }
    if (endsAt) {
      payload.ends_at = endsAt;
    }

    const res = await fetch(`${apiBase}/discounts/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      metric('billing.discount_created', 1, { outcome: 'polar_error' });
      const msg =
        res.status === 403 || res.status === 401
          ? 'Tu token de Polar necesita el permiso "discounts:write" para crear cupones desde aquí.'
          : data?.detail || 'No se pudo crear el cupón en Polar';
      return Response.json({ error: msg }, { status: 502, headers });
    }

    metric('billing.discount_created', 1, { outcome: 'success' });
    return Response.json(
      {
        discount: {
          id: data.id,
          name: data.name,
          code: data.code,
          percentOff,
          duration: data.duration,
          maxRedemptions: data.max_redemptions || null,
        },
      },
      { status: 201, headers }
    );
  } catch (err) {
    metric('billing.discount_created', 1, { outcome: 'error' });
    return Response.json({ error: err?.message || 'Error al crear cupón' }, { status: 500, headers });
  } finally {
    metric('billing.discounts_latency_ms', Math.round(performance.now() - startedAt), { op: 'create' });
  }
}

export async function DELETE(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);

  try {
    const { user, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    if (!isAdminUser(user)) {
      return Response.json({ error: 'Acceso restringido al administrador' }, { status: 403, headers });
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return Response.json({ error: 'Falta id del cupón' }, { status: 400, headers });
    }

    const { token, apiBase } = getPolarConfig();
    const res = await fetch(`${apiBase}/discounts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return Response.json({ error: 'No se pudo eliminar el cupón en Polar' }, { status: 502, headers });
    }

    metric('billing.discount_deleted', 1, { outcome: 'success' });
    return Response.json({ deleted: true }, { headers });
  } catch (err) {
    return Response.json({ error: err?.message || 'Error al eliminar cupón' }, { status: 500, headers });
  } finally {
    metric('billing.discounts_latency_ms', Math.round(performance.now() - startedAt), { op: 'delete' });
  }
}
