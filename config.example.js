/**
 * Optioneel: kopieer naar config.js.
 * Remote data loopt via /api/* (service role op de server).
 * Portal SSO-secret override alleen nodig als die afwijkt van de ingebouwde fallback
 * (zelfde als chillouts PORTAL_SSO_SECRET).
 */
window.__O2_SUPABASE__ = {
  // Legacy fields (niet meer gebruikt voor DB-toegang in de browser):
  url: 'https://etwyxdbkagbihadvfesq.supabase.co',
  anonKey: ''
  // portalSsoSecret: '…' // optioneel; anders fallback / server PORTAL_SSO_SECRET
};
