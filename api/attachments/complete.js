'use strict';

const { requireSession } = require('../../lib/auth');
const { getServiceClient, supabaseConfigured } = require('../../lib/supabase');
const { json, readJsonBody, handleOptions } = require('../../lib/http');

const BUCKET = 'o2_attachments';
const TABLE = 'o2_attachments';

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;

  if (req.method !== 'POST') {
    return json(res, 405, { success: false, error: 'Method not allowed' });
  }

  if (!supabaseConfigured()) {
    return json(res, 503, { success: false, error: 'Server database niet geconfigureerd' });
  }

  const auth = requireSession(req);
  if (!auth.ok) return json(res, auth.status, { success: false, error: auth.error });

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return json(res, 400, { success: false, error: 'Ongeldige JSON' });
  }

  const {
    id,
    incidentId,
    section,
    opvolgingNr,
    name,
    storagePath,
    size,
    mimeType,
  } = body;

  if (!id || !incidentId || !section || !name || !storagePath) {
    return json(res, 400, { success: false, error: 'Verplichte velden ontbreken' });
  }

  const fileUrl = `/api/attachments/file?path=${encodeURIComponent(storagePath)}`;
  const row = {
    id,
    incident_id: incidentId,
    section,
    opvolging_nr: opvolgingNr ?? null,
    name,
    url: fileUrl,
    storage_path: storagePath,
    size: size || 0,
    mime_type: mimeType || '',
  };

  const sb = getServiceClient();
  const { error: insertError } = await sb.from(TABLE).upsert(row, { onConflict: 'id' });
  if (insertError) {
    console.warn('O2 attachment metadata:', insertError);
  }

  // Optional: ensure object exists (best-effort)
  try {
    await sb.storage.from(BUCKET).list(storagePath.split('/').slice(0, -1).join('/'));
  } catch {
    /* ignore */
  }

  return json(res, 200, {
    success: true,
    file: {
      id,
      name,
      size: size || 0,
      mimeType: mimeType || '',
      url: fileUrl,
      storagePath,
    },
  });
};
