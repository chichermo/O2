'use strict';

const { requireSession } = require('../../lib/auth');
const { getServiceClient, supabaseConfigured } = require('../../lib/supabase');
const { json, handleOptions } = require('../../lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;

  if (!supabaseConfigured()) {
    return json(res, 503, { success: false, error: 'Server database niet geconfigureerd' });
  }

  const auth = requireSession(req);
  if (!auth.ok) return json(res, auth.status, { success: false, error: auth.error });

  if (req.method !== 'DELETE') {
    return json(res, 405, { success: false, error: 'Method not allowed' });
  }

  const id = req.query?.id;
  if (!id) {
    return json(res, 400, { success: false, error: 'id is verplicht' });
  }

  const sb = getServiceClient();
  const { error } = await sb.from('o2_incidenten').delete().eq('id', id);
  if (error) {
    console.error('O2 incident delete:', error);
    return json(res, 500, { success: false, error: error.message });
  }
  return json(res, 200, { success: true, mode: 'supabase' });
};
