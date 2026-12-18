/**
 * Portal SSO-sessie voor O2 (Element → O2).
 * Lijsten & bulk alleen voor Chillouts-role "admin".
 * API-sessie: na portal-token → /api/auth/session (Bearer + HttpOnly cookie).
 */
(function () {
  const SESSION_KEY = 'o2_portal_session';
  const API_TOKEN_KEY = 'o2_api_session_token';
  /** HMAC-secret voor Element portal SSO-token (zelfde fallback als chillouts). */
  const FALLBACK_SECRET = 'element-portal-sso-v1-school-internal';

  function getSecret() {
    const cfg = window.__O2_SUPABASE__ || {};
    return cfg.portalSsoSecret || window.__O2_PORTAL_SSO_SECRET__ || FALLBACK_SECRET;
  }

  function fromBase64Url(input) {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
    const binary = atob(padded + pad);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }

  function toBase64Url(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = '';
    for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function verifyToken(token) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(getSecret()),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const expected = toBase64Url(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
    if (expected !== sig) return null;
    try {
      const json = new TextDecoder().decode(fromBase64Url(body));
      const payload = JSON.parse(json);
      if (!payload?.username || !payload?.exp) return null;
      if (payload.exp < Math.floor(Date.now() / 1000)) return null;
      return payload;
    } catch {
      return null;
    }
  }

  function writeSession(session) {
    // localStorage zodat admin-sessie blijft na refresh in hetzelfde browserprofiel
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function writeApiToken(token) {
    if (!token) return;
    localStorage.setItem(API_TOKEN_KEY, token);
    sessionStorage.setItem(API_TOKEN_KEY, token);
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(API_TOKEN_KEY);
    sessionStorage.removeItem(API_TOKEN_KEY);
  }

  function readSession() {
    try {
      const raw =
        sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || 'null';
      const s = JSON.parse(raw);
      if (!s || !s.role) return null;
      // Sessie max 12 uur geldig
      if (s.at) {
        const ageMs = Date.now() - new Date(s.at).getTime();
        if (Number.isFinite(ageMs) && ageMs > 12 * 60 * 60 * 1000) {
          clearSession();
          return null;
        }
      }
      return s;
    } catch {
      return null;
    }
  }

  function getApiToken() {
    if (!readSession()) return '';
    return (
      sessionStorage.getItem(API_TOKEN_KEY) || localStorage.getItem(API_TOKEN_KEY) || ''
    );
  }

  function isAdmin() {
    const s = readSession();
    return !!(s && String(s.role).toLowerCase() === 'admin');
  }

  function getUsername() {
    return readSession()?.username || '';
  }

  /**
   * Wissel kort portal-SSO-token in voor API-sessie (cookie + Bearer-token).
   * Faalt soft: UI-sessie blijft; remote API heeft dan geen token.
   */
  async function exchangePortalToken(token, fallbackUser) {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ token, user: fallbackUser || '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.sessionToken) {
        console.warn('O2 API session exchange:', data.error || res.status);
        return null;
      }
      writeApiToken(data.sessionToken);
      return data;
    } catch (err) {
      console.warn('O2 API session exchange failed:', err);
      return null;
    }
  }

  async function apiFetch(url, init) {
    const headers = new Headers((init && init.headers) || {});
    const token = getApiToken();
    if (token) headers.set('Authorization', 'Bearer ' + token);
    if (init && init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(url, {
      ...init,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  }

  window.O2Auth = {
    SESSION_KEY,
    API_TOKEN_KEY,
    verifyToken,
    readSession,
    writeSession,
    writeApiToken,
    clearSession,
    getApiToken,
    isAdmin,
    getUsername,
    exchangePortalToken,
    apiFetch,
    async acceptPortalToken(token, fallbackUser) {
      const payload = await verifyToken(token);
      if (!payload) return null;
      const session = {
        username: payload.username || fallbackUser || '',
        role: payload.role || 'reports_access',
        from: 'element-portal',
        at: new Date().toISOString(),
      };
      writeSession(session);
      await exchangePortalToken(token, fallbackUser);
      return session;
    },
  };
})();
