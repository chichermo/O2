'use strict';

const {
  verifyPortalToken,
  mintSessionToken,
  sessionCookieHeader,
  SESSION_TTL_SECONDS,
} = require('../../lib/auth');
const { json, readJsonBody, handleOptions, setCors } = require('../../lib/http');
const { supabaseConfigured } = require('../../lib/supabase');

/**
 * Exchange a short-lived Element portal SSO token for a 12h O2 API session token.
 * Portal-entry keeps verifying client-side for UI; this mints the server session.
 */
module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;

  if (req.method !== 'POST') {
    return json(res, 405, { success: false, error: 'Method not allowed' });
  }

  if (!supabaseConfigured()) {
    return json(res, 503, {
      success: false,
      error: 'Server database niet geconfigureerd (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)',
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return json(res, 400, { success: false, error: 'Ongeldige JSON' });
  }

  const payload = verifyPortalToken(body.token);
  if (!payload) {
    return json(res, 401, { success: false, error: 'Ongeldige of verlopen portal-link' });
  }

  const minted = mintSessionToken({
    username: payload.username || body.user || '',
    role: payload.role || 'reports_access',
    at: new Date().toISOString(),
  });
  if (!minted) {
    return json(res, 400, { success: false, error: 'Gebruikersnaam ontbreekt' });
  }

  setCors(res);
  res.setHeader('Set-Cookie', sessionCookieHeader(minted.token, SESSION_TTL_SECONDS));
  return json(res, 200, {
    success: true,
    sessionToken: minted.token,
    session: {
      username: minted.session.username,
      role: minted.session.role,
      from: 'element-portal',
      at: minted.session.at,
      exp: minted.session.exp,
    },
  });
};
