'use strict';

const { requireSession } = require('../../lib/auth');
const { getServiceClient, supabaseConfigured } = require('../../lib/supabase');
const { json, readJsonBody, handleOptions } = require('../../lib/http');

const BUCKET = 'o2_attachments';
const MAX_BYTES = 10 * 1024 * 1024;

function sanitizeName(name) {
  return String(name || 'bestand').replace(/[^\w.\-() ]+/g, '_').slice(0, 120);
}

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
    incidentId,
    section,
    fileId,
    name,
    mimeType,
    size,
    opvolgingNr,
  } = body;

  if (!incidentId || !section || !fileId || !name) {
    return json(res, 400, {
      success: false,
      error: 'incidentId, section, fileId en name zijn verplicht',
    });
  }
  if (section !== 'beschrijving' && section !== 'opvolging') {
    return json(res, 400, { success: false, error: 'Ongeldige section' });
  }
  if (size != null && Number(size) > MAX_BYTES) {
    return json(res, 400, { success: false, error: 'Bestand te groot (max 10 MB)' });
  }

  const ext = (String(name).split('.').pop() || 'bin').toLowerCase().replace(/[^\w]+/g, '');
  const storagePath = `${incidentId}/${section}${
    opvolgingNr != null ? `-opv${opvolgingNr}` : ''
  }/${fileId}.${ext || 'bin'}`;

  const sb = getServiceClient();
  const { data, error } = await sb.storage
    .from(BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: true });

  if (error || !data?.signedUrl) {
    console.error('O2 attachment sign:', error);
    return json(res, 500, {
      success: false,
      error: error?.message || 'Kon upload-URL niet maken',
    });
  }

  return json(res, 200, {
    success: true,
    storagePath,
    signedUrl: data.signedUrl,
    token: data.token || null,
    path: data.path || storagePath,
    name: sanitizeName(name),
    mimeType: mimeType || '',
    fileUrl: `/api/attachments/file?path=${encodeURIComponent(storagePath)}`,
  });
};
