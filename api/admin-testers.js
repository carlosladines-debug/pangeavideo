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

    const { data, error: listErr } = await admin.auth.admin.listUsers({ perPage: 200 });
    if (listErr) throw listErr;

    const testers = (data?.users || [])
      .filter((u) => isTesterUser(u))
      .map((u) => ({
        id: u.id,
        email: u.email,
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at || null,
      }));

    return Response.json({ testers }, { headers });
  } catch (err) {
    return Response.json({ error: err?.message || 'Error al listar testeadores' }, { status: 500, headers });
  }
}

export async function POST(request) {
  const headers = buildCorsHeaders(request);
  try {
    const { user, admin, error } = await authenticateRequest(request);
    if (error || !user) {
      return Response.json({ error: error || 'No autorizado' }, { status: 401, headers });
    }
    if (!isAdminUser(user)) {
      return Response.json({ error: 'Solo el administrador puede crear testeadores' }, { status: 403, headers });
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    if (!email || !email.includes('@')) {
      return Response.json({ error: 'Ingresa un correo válido' }, { status: 400, headers });
    }

    const { data: listData } = await admin.auth.admin.listUsers({ perPage: 200 });
    const existing = (listData?.users || []).find((u) => String(u.email || '').toLowerCase() === email);

    let targetUser = null;
    if (existing) {
      const nextAppMeta = { ...(existing.app_metadata || {}), role: 'tester', is_tester: true };
      const updatePayload = { app_metadata: nextAppMeta };
      if (password && password.length >= 6) updatePayload.password = password;
      const { data: upd, error: updErr } = await admin.auth.admin.updateUserById(existing.id, updatePayload);
      if (updErr) throw updErr;
      targetUser = upd.user;
    } else {
      if (!password || password.length < 6) {
        return Response.json({ error: 'La contraseña debe tener al menos 6 caracteres' }, { status: 400, headers });
      }
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { role: 'tester', is_tester: true },
      });
      if (createErr) throw createErr;
      targetUser = created.user;
    }

    await admin.from('profiles').upsert(
      {
        id: targetUser.id,
        email: targetUser.email || email,
        plan: 'pro_annual',
        subscription_status: 'active',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    return Response.json(
      {
        tester: {
          id: targetUser.id,
          email: targetUser.email,
          createdAt: targetUser.created_at,
          lastSignInAt: targetUser.last_sign_in_at || null,
        },
      },
      { status: 201, headers }
    );
  } catch (err) {
    return Response.json({ error: err?.message || 'No se pudo crear la cuenta tester' }, { status: 500, headers });
  }
}

export async function DELETE(request) {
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
    const id = String(url.searchParams.get('id') || '').trim();
    if (!id) {
      return Response.json({ error: 'Falta el ID del tester' }, { status: 400, headers });
    }

    const { data: found } = await admin.auth.admin.getUserById(id);
    const prevMeta = found?.user?.app_metadata || {};
    await admin.auth.admin.updateUserById(id, {
      app_metadata: { ...prevMeta, role: 'user', is_tester: false },
    });
    await admin
      .from('profiles')
      .update({ plan: 'free', subscription_status: 'inactive', updated_at: new Date().toISOString() })
      .eq('id', id);

    return Response.json({ ok: true }, { headers });
  } catch (err) {
    return Response.json({ error: err?.message || 'No se pudo revocar el tester' }, { status: 500, headers });
  }
}
