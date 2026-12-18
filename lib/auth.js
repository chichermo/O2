'use strict';

const crypto = require('crypto');

/**
 * Same fallback as chillouts lib/portal-sso.ts and js/o2-auth.js.
 * Prefer PORTAL_SSO_SECRET on Vercel; fallback keeps portal SSO working
 * until the env var is set on O2.
 */
const FALLBACK_SECRET = 'element-portal-sso-v1-school-internal';

const SESSION_TTL_SECONDS = 12 * 60 * 60;
const SESSION_TYP = 'o2_session';
const COOKIE_NAME = 'o2_session';

function getPortalSecret() {
  return process.env.PORTAL_SSO_SECRET || FALLBACK_SECRET;
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function verifyPortalToken(token) {
  const secret = getPortalSecret();
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;

  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!timingSafeEqualStr(expected, sig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload?.username || !payload?.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function mintSessionToken(payload) {
  const now = Math.floor(Date.now() / 1000);
  const bodyObj = {
    typ: SESSION_TYP,
    username: String(payload.username || ''),
    role: String(payload.role || 'reports_access'),
    at: payload.at || new Date().toISOString(),
    exp: now + SESSION_TTL_SECONDS,
  };
  if (!bodyObj.username) return null;
  const body = Buffer.from(JSON.stringify(bodyObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getPortalSecret()).update(body).digest('base64url');
  return { token: `${body}.${sig}`, session: bodyObj };
}

function verifySessionToken(token) {
  const secret = getPortalSecret();
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;

  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!timingSafeEqualStr(expected, sig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.typ !== SESSION_TYP) return null;
    if (!payload?.username || !payload?.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      username: String(payload.username),
      role: String(payload.role || 'reports_access'),
      at: payload.at || null,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  String(header)
    .split(';')
    .forEach((part) => {
      const idx = part.indexOf('=');
      if (idx === -1) return;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (key) out[key] = decodeURIComponent(val);
    });
  return out;
}

function getBearerToken(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

function getSessionTokenFromRequest(req) {
  const bearer = getBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req);
  return cookies[COOKIE_NAME] || '';
}

function sessionCookieHeader(token, maxAgeSeconds) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function clearSessionCookieHeader() {
  const parts = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

/**
 * Require a valid O2 API session (minted after portal SSO).
 * Accepts Authorization: Bearer <token> or HttpOnly cookie.
 */
function requireSession(req) {
  const token = getSessionTokenFromRequest(req);
  if (!token) {
    return { ok: false, status: 401, error: 'Niet geauthenticeerd' };
  }
  const user = verifySessionToken(token);
  if (!user) {
    return { ok: false, status: 401, error: 'Ongeldige of verlopen sessie' };
  }
  return { ok: true, user, token };
}

function isAdmin(user) {
  return !!(user && String(user.role).toLowerCase() === 'admin');
}

module.exports = {
  verifyPortalToken,
  mintSessionToken,
  verifySessionToken,
  requireSession,
  isAdmin,
  sessionCookieHeader,
  clearSessionCookieHeader,
  SESSION_TTL_SECONDS,
  COOKIE_NAME,
};
