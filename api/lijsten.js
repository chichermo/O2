'use strict';

const { requireSession, isAdmin } = require('../lib/auth');
const { getServiceClient, supabaseConfigured } = require('../lib/supabase');
const { json, readJsonBody, handleOptions } = require('../lib/http');

const LIJSTEN_SETTINGS_KEY = 'o2_lijsten';

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;

  if (!supabaseConfigured()) {
    return json(res, 503, { success: false, error: 'Server database niet geconfigureerd' });
  }

  const auth = requireSession(req);
  if (!auth.ok) return json(res, auth.status, { success: false, error: auth.error });

  const sb = getServiceClient();

  if (req.method === 'GET') {
    const { data, error } = await sb
      .from('app_settings')
      .select('value')
      .eq('key', LIJSTEN_SETTINGS_KEY)
      .maybeSingle();
    if (error) {
      console.error('O2 lijsten load:', error);
      return json(res, 500, { success: false, error: error.message });
    }
    const value = data?.value;
    if (!value || typeof value !== 'object') {
      return json(res, 200, { success: true, lijsten: null });
    }
    return json(res, 200, {
      success: true,
      lijsten: {
        leerlingen: Array.isArray(value.leerlingen) ? value.leerlingen : [],
        personeel: Array.isArray(value.personeel) ? value.personeel : [],
        team: Array.isArray(value.team) ? value.team : [],
      },
    });
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    if (!isAdmin(auth.user)) {
      return json(res, 403, { success: false, error: 'Alleen admin mag lijsten wijzigen' });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return json(res, 400, { success: false, error: 'Ongeldige JSON' });
    }
    const lijsten = body.lijsten || body;
    const payload = {
      leerlingen: Array.isArray(lijsten?.leerlingen) ? lijsten.leerlingen : [],
      personeel: Array.isArray(lijsten?.personeel) ? lijsten.personeel : [],
      team: Array.isArray(lijsten?.team) ? lijsten.team : [],
    };
    const { error } = await sb.from('app_settings').upsert(
      {
        key: LIJSTEN_SETTINGS_KEY,
        value: payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    if (error) {
      console.error('O2 lijsten save:', error);
      return json(res, 500, { success: false, error: error.message });
    }
    return json(res, 200, { success: true, mode: 'supabase', lijsten: payload });
  }

  return json(res, 405, { success: false, error: 'Method not allowed' });
};
