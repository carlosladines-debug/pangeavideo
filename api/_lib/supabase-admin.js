import { createClient } from '@supabase/supabase-js';
import { createHmac, timingSafeEqual } from 'node:crypto';

const STATIC_ALLOWED_ORIGINS = new Set([
  'https://pangeavideo.vercel.app',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'http://localhost:5173',
]);

export function buildCorsHeaders(request, extra = {}) {
  const origin = request?.headers?.get('origin') || '';
  const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
  const allowed =
    origin && (STATIC_ALLOWED_ORIGINS.has(origin) || (appUrl && origin === appUrl));

  const headers = {
    'Cache-Control': 'no-store',
    ...extra,
  };
  if (allowed) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, X-Pangea-Device-Id';
    headers['Vary'] = 'Origin';
  }
  return headers;
}

export function handleCorsPreflight(request) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
}

export function isAdminUser(user) {
  if (user?.app_metadata?.role === 'admin' || user?.app_metadata?.is_admin === true) {
    return true;
  }
  const email = (user?.email || '').trim().toLowerCase();
  if (!email) return false;
  const raw = process.env.ADMIN_EMAILS || 'carlos.ladines@gmail.com';
  const admins = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email);
}

export function isTesterUser(user) {
  return user?.app_metadata?.role === 'tester' || user?.app_metadata?.is_tester === true;
}

export function getMaxConcurrentDevices(plan, isPro) {
  return isPro && plan === 'pro_annual' ? 2 : 1;
}

export function extractDeviceId(request) {
  const raw = request?.headers?.get?.('x-pangea-device-id') || '';
  return String(raw).trim().slice(0, 128);
}

export function evaluateDeviceAccess({
  activeDevices,
  deviceId,
  maxDevices = 1,
  register = false,
  nowIso = new Date().toISOString(),
}) {
  const cleanId = String(deviceId || '').trim().slice(0, 128);
  const limit = Math.max(1, Number(maxDevices) || 1);
  const list = Array.isArray(activeDevices)
    ? activeDevices
        .filter((d) => d && typeof d.id === 'string' && d.id.trim())
        .map((d) => ({ id: d.id.trim(), seenAt: d.seenAt || nowIso }))
    : [];

  if (!cleanId) {
    return { allowed: true, devices: list.slice(-limit), maxDevices: limit, changed: false };
  }

  if (register) {
    const filtered = list.filter((d) => d.id !== cleanId);
    filtered.push({ id: cleanId, seenAt: nowIso });
    const next = filtered.slice(-limit);
    return { allowed: true, devices: next, maxDevices: limit, changed: true };
  }

  const window = list.slice(-limit);
  if (window.length === 0) {
    return {
      allowed: true,
      devices: [{ id: cleanId, seenAt: nowIso }],
      maxDevices: limit,
      changed: true,
    };
  }

  const existingIdx = window.findIndex((d) => d.id === cleanId);
  if (existingIdx >= 0) {
    const next = window.map((d, i) => (i === existingIdx ? { ...d, seenAt: nowIso } : d));
    return { allowed: true, devices: next, maxDevices: limit, changed: false };
  }

  return {
    allowed: false,
    code: 'DEVICE_LIMIT_EXCEEDED',
    devices: window,
    maxDevices: limit,
    changed: false,
  };
}

export function removeDeviceFromList(activeDevices, deviceId) {
  const cleanId = String(deviceId || '').trim();
  if (!Array.isArray(activeDevices) || !cleanId) return [];
  return activeDevices.filter((d) => d && d.id !== cleanId);
}

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Faltan variables SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el servidor');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authenticateRequest(request) {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return { user: null, error: 'Token de sesión requerido' };

  const admin = getSupabaseAdmin();
  const { data, error } = await admin.auth.getUser(match[1]);
  if (error || !data?.user) {
    return { user: null, error: 'Sesión inválida o expirada' };
  }
  return { user: data.user, admin, error: null };
}

/**
 * Verifies Standard Webhooks HMAC-SHA256 signature sent by Polar (polar.sh).
 * Headers: webhook-id, webhook-timestamp, webhook-signature ("v1,<base64> ...")
 */
export function verifyPolarWebhookSignature({
  rawBody,
  webhookId,
  webhookTimestamp,
  webhookSignature,
  secret,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = 300,
}) {
  if (!rawBody || !webhookId || !webhookTimestamp || !webhookSignature || !secret) {
    return false;
  }

  const ts = Number(webhookTimestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > toleranceSec) {
    return false;
  }

  // Standard Webhooks secrets may start with "whsec_" or "polar_whs_" and be base64 or raw UTF-8
  let keyBytes;
  if (secret.startsWith('whsec_')) {
    keyBytes = Buffer.from(secret.slice('whsec_'.length), 'base64');
  } else if (secret.startsWith('polar_whs_')) {
    // Polar signs with the raw UTF-8 secret or base64 depending on version; test both safely
    keyBytes = Buffer.from(secret, 'utf8');
  } else {
    keyBytes = Buffer.from(secret, 'utf8');
  }

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expected = createHmac('sha256', keyBytes).update(signedContent).digest('base64');
  const expectedBuf = Buffer.from(expected, 'utf8');

  const altKey = secret.startsWith('polar_whs_')
    ? Buffer.from(secret.slice('polar_whs_'.length), 'base64')
    : null;
  const altExpectedBuf = altKey
    ? Buffer.from(createHmac('sha256', altKey).update(signedContent).digest('base64'), 'utf8')
    : null;

  const signatures = webhookSignature.split(' ').filter(Boolean);
  for (const part of signatures) {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) continue;
    const sigBuf = Buffer.from(sig, 'utf8');
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      return true;
    }
    if (altExpectedBuf && sigBuf.length === altExpectedBuf.length && timingSafeEqual(sigBuf, altExpectedBuf)) {
      return true;
    }
  }
  return false;
}

/**
 * Stacks remaining paid days when upgrading from Monthly to Annual (capped at 60 days to stay idempotent).
 */
export function computeStackedPeriodEnd({
  existingPlan = 'free',
  existingPeriodEnd = null,
  newPlan = 'pro_monthly',
  incomingPeriodEnd = null,
  nowMs = Date.now(),
}) {
  if (!incomingPeriodEnd) return null;
  const incMs = new Date(incomingPeriodEnd).getTime();
  if (!Number.isFinite(incMs)) return incomingPeriodEnd;
  if (existingPlan === 'pro_monthly' && newPlan === 'pro_annual' && existingPeriodEnd) {
    const extMs = new Date(existingPeriodEnd).getTime();
    if (Number.isFinite(extMs) && extMs > nowMs) {
      const remainingMs = Math.min(60 * 86_400_000, extMs - nowMs);
      return new Date(incMs + remainingMs).toISOString();
    }
  }
  return new Date(incMs).toISOString();
}
