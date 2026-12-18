'use strict';

const { requireSession } = require('../../lib/auth');
const { getServiceClient, supabaseConfigured } = require('../../lib/supabase');
const { json, handleOptions, setCors } = require('../../lib/http');

const BUCKET = 'o2_attachments';
const SIGNED_TTL_SECONDS = 60 * 60; // 1 hour

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;

  if (req.method !== 'GET') {
    return json(res, 405, { success: false, error: 'Method not allowed' });
  }

  if (!supabaseConfigured()) {
    return json(res, 503, { success: false, error: 'Server database niet geconfigureerd' });
  }

  const auth = requireSession(req);
  if (!auth.ok) return json(res, auth.status, { success: false, error: auth.error });

  const path = typeof req.query?.path === 'string' ? req.query.path : '';
  if (!path || path.includes('..') || path.startsWith('/')) {
    return json(res, 400, { success: false, error: 'Ongeldig pad' });
  }

  const sb = getServiceClient();
  const { data, error } = await sb.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    console.error('O2 attachment file:', error);
    return json(res, 404, { success: false, error: error?.message || 'Bestand niet gevonden' });
  }

  setCors(res);
  res.statusCode = 302;
  res.setHeader('Location', data.signedUrl);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
};
