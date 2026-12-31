import { metric } from '@vercel/functions';
import {
  authenticateRequest,
  buildCorsHeaders,
  handleCorsPreflight,
  isAdminUser,
  isTesterUser,
} from './_lib/supabase-admin.js';

export async function OPTIONS(request) {
  return handleCorsPreflight(request);
}

function extractUserName(u) {
  const meta = u?.user_metadata || {};
  const raw = meta.full_name || meta.name || meta.display_name || '';
  if (String(raw).trim()) return String(raw).trim();
  const email = String(u?.email || '');
  return email.includes('@') ? email.split('@')[0] : email || 'Usuario';
}

function serializeMember(u, profile) {
  const isAdmin = isAdminUser(u);
  const isTester = isTesterUser(u);
  const isLifetime = Boolean(u?.app_metadata?.is_lifetime) || isAdmin;
  const isGift = Boolean(u?.app_metadata?.is_gift || u?.app_metadata?.gift);
  const plan = profile?.plan || 'free';
  const subscriptionStatus = profile?.subscription_status || 'inactive';
  return {
    id: u.id,
    email: u.email || profile?.email || '',
    name: extractUserName(u),
    plan,
    subscriptionStatus,
    isPro: subscriptionStatus === 'active' || isLifetime || isTester,
    isLifetime,
    isGift,
    isAdmin,
    isTester,
    currentPeriodEnd: isLifetime ? null : profile?.current_period_end || null,
    createdAt: u.created_at || null,
    lastSignInAt: u.last_sign_in_at || null,
  };
}

export async function GET(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);
  try {
    const { user, admin, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    if (!isAdminUser(user)) {
      return Response.json({ error: 'Acceso restringido al administrador' }, { status: 403, headers });
    }

    const url = new URL(request.url);
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();

    const [{ data: usersData, error: listErr }, { data: profilesData }] = await Promise.all([
      admin.auth.admin.listUsers({ perPage: 200 }),
      admin
        .from('profiles')
        .select('id, email, plan, subscription_status, current_period_end, updated_at')
        .limit(300),
    ]);
    if (listErr) throw listErr;

    const profById = new Map((profilesData || []).map((p) => [p.id, p]));
    let members = (usersData?.users || []).map((u) => serializeMember(u, profById.get(u.id)));

    if (q) {
      members = members.filter(
        (m) =>
          m.email.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q)
      );
    }

    members.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    metric('admin.memberships_listed', 1, { outcome: 'success' });
    return Response.json({ members }, { headers });
  } catch (err) {
    metric('admin.memberships_listed', 1, { outcome: 'error' });
    return Response.json(
      { error: err?.message || 'Error al listar cuentas' },
      { status: 500, headers }
    );
  } finally {
    metric('admin.memberships_latency_ms', Math.round(performance.now() - startedAt), { method: 'GET' });
  }
}

export async function POST(request) {
  const startedAt = performance.now();
  const headers = buildCorsHeaders(request);
  let grant = 'monthly';
  try {
    const { user, admin, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    if (!isAdminUser(user)) {
      return Response.json({ error: 'Solo el administrador puede otorgar membresías' }, { status: 403, headers });
    }

    const body = await request.json().catch(() => ({}));
    const userId = String(body?.userId || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    grant = String(body?.grant || '').trim().toLowerCase();

    if (!['monthly', 'annual', 'lifetime', 'free'].includes(grant)) {
      return Response.json(
        { error: 'Tipo de membresía inválido. Usa monthly, annual, lifetime o free.' },
        { status: 400, headers }
      );
    }

    let targetUser = null;
    if (userId) {
      const { data: found, error: findErr } = await admin.auth.admin.getUserById(userId);
      if (findErr) throw findErr;
      targetUser = found?.user || null;
    } else if (email) {
      const { data: listData, error: listErr } = await admin.auth.admin.listUsers({ perPage: 200 });
      if (listErr) throw listErr;
      targetUser = (listData?.users || []).find((u) => String(u.email || '').trim().toLowerCase() === email) || null;
    }

    if (!targetUser) {
      return Response.json({ error: 'No se encontró la cuenta solicitada' }, { status: 404, headers });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const prevMeta = targetUser.app_metadata || {};

    let nextPlan = 'free';
    let nextStatus = 'inactive';
    let nextPeriodEnd = null;
    let nextMeta = { ...prevMeta };

    if (grant === 'monthly') {
      nextPlan = 'pro_monthly';
      nextStatus = 'active';
      nextPeriodEnd = new Date(nowMs + 30 * 86_400_000).toISOString();
      nextMeta = {
        ...prevMeta,
        is_gift: true,
        is_lifetime: false,
        granted_plan: 'monthly',
        granted_at: nowIso,
      };
    } else if (grant === 'annual') {
      nextPlan = 'pro_annual';
      nextStatus = 'active';
      nextPeriodEnd = new Date(nowMs + 365 * 86_400_000).toISOString();
      nextMeta = {
        ...prevMeta,
        is_gift: true,
        is_lifetime: false,
        granted_plan: 'annual',
        granted_at: nowIso,
      };
    } else if (grant === 'lifetime') {
      nextPlan = 'pro_annual';
      nextStatus = 'active';
      nextPeriodEnd = null;
      nextMeta = {
        ...prevMeta,
        is_gift: true,
        is_lifetime: true,
        granted_plan: 'lifetime',
        granted_at: nowIso,
      };
    } else {
      nextPlan = 'free';
      nextStatus = 'inactive';
      nextPeriodEnd = null;
      nextMeta = {
        ...prevMeta,
        is_lifetime: false,
        granted_plan: null,
      };
    }

    const { data: updatedAuth, error: authUpdErr } = await admin.auth.admin.updateUserById(targetUser.id, {
      app_metadata: nextMeta,
    });
    if (authUpdErr) throw authUpdErr;

    const { data: upsertedProfile, error: profErr } = await admin
      .from('profiles')
      .upsert(
        {
          id: targetUser.id,
          email: targetUser.email || email,
          plan: nextPlan,
          subscription_status: nextStatus,
          current_period_end: nextPeriodEnd,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      )
      .select('id, email, plan, subscription_status, current_period_end, updated_at')
      .single();
    if (profErr) throw profErr;

    metric('admin.membership_granted', 1, { grant, outcome: 'success' });
    return Response.json(
      { member: serializeMember(updatedAuth?.user || targetUser, upsertedProfile) },
      { headers }
    );
  } catch (err) {
    metric('admin.membership_granted', 1, { grant, outcome: 'error' });
    return Response.json(
      { error: err?.message || 'No se pudo actualizar la membresía' },
      { status: 500, headers }
    );
  } finally {
    metric('admin.memberships_latency_ms', Math.round(performance.now() - startedAt), { method: 'POST' });
  }
}
