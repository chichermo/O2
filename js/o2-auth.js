/**
 * Portal SSO-sessie voor O2 (Element → O2).
 * Token-verificatie gebeurt alleen server-side via POST /api/auth/session
 * (PORTAL_SSO_SECRET). Geen SSO-secret in de browser.
 * Lijsten & bulk alleen voor Chillouts-role "admin".
 */
(function () {
  const SESSION_KEY = 'o2_portal_session';
  const API_TOKEN_KEY = 'o2_api_session_token';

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
   * Server verifieert HMAC met PORTAL_SSO_SECRET.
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
    readSession,
    writeSession,
    writeApiToken,
    clearSession,
    getApiToken,
    isAdmin,
    getUsername,
    exchangePortalToken,
    apiFetch,
    /**
     * Accepteer Element portal-token via server-verificatie alleen.
     * Geen client-side HMAC / secret.
     */
    async acceptPortalToken(token, fallbackUser) {
      if (!token) return null;
      const data = await exchangePortalToken(token, fallbackUser);
      if (!data || !data.sessionToken || !data.session) return null;
      const session = {
        username: data.session.username || fallbackUser || '',
        role: data.session.role || 'reports_access',
        from: 'element-portal',
        at: data.session.at || new Date().toISOString(),
      };
      writeSession(session);
      return session;
    },
  };
})();
