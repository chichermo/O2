/**
 * Optioneel: kopieer naar config.js.
 * Geen anon key en geen portal SSO-secret in de browser.
 * Remote data: /api/* met SUPABASE_SERVICE_ROLE_KEY op Vercel.
 * Portal login: POST /api/auth/session met PORTAL_SSO_SECRET op Vercel.
 */
window.__O2_SUPABASE__ = {};
