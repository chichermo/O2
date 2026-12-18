'use strict';

const { requireSession } = require('../../lib/auth');
const { getServiceClient, supabaseConfigured } = require('../../lib/supabase');
const { json, readJsonBody, handleOptions } = require('../../lib/http');
const {
  rowToIncident,
  incidentToRow,
  rewriteIncidentAttachments,
} = require('../../lib/incidents');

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
      .from('o2_incidenten')
      .select('*')
      .order('opgeslagen_op', { ascending: true });
    if (error) {
      console.error('O2 incidents load:', error);
      return json(res, 500, { success: false, error: error.message });
    }
    const incidents = (data || [])
      .map(rowToIncident)
      .map(rewriteIncidentAttachments);
    return json(res, 200, { success: true, incidents });
  }

  if (req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return json(res, 400, { success: false, error: 'Ongeldige JSON' });
    }
    const incident = body.incident;
    if (!incident || !incident.id) {
      return json(res, 400, { success: false, error: 'incident.id is verplicht' });
    }

    const updated = !!body.updated;
    const row = incidentToRow(incident);
    const write = (payload) =>
      updated
        ? sb.from('o2_incidenten').update(payload).eq('id', incident.id)
        : sb.from('o2_incidenten').insert(payload);

    let { error } = await write(row);
    if (error && /beschrijving_bijlagen/i.test(error.message || '')) {
      const withoutAttachments = { ...row };
      delete withoutAttachments.beschrijving_bijlagen;
      ({ error } = await write(withoutAttachments));
    }
    if (error) {
      console.error('O2 incidents save:', error);
      return json(res, 500, { success: false, error: error.message });
    }
    return json(res, 200, {
      success: true,
      mode: 'supabase',
      updated,
      incident: rewriteIncidentAttachments(incident),
    });
  }

  if (req.method === 'DELETE') {
    // DELETE without id = clear all (same as previous client behaviour for any session)
    const { error } = await sb.from('o2_incidenten').delete().neq('id', '');
    if (error) {
      console.error('O2 incidents clear:', error);
      return json(res, 500, { success: false, error: error.message });
    }
    return json(res, 200, { success: true, mode: 'supabase' });
  }

  return json(res, 405, { success: false, error: 'Method not allowed' });
};
