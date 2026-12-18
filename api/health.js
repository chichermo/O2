'use strict';

const { json, handleOptions } = require('../lib/http');
const { supabaseConfigured } = require('../lib/supabase');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'GET') {
    return json(res, 405, { success: false, error: 'Method not allowed' });
  }
  return json(res, 200, {
    success: true,
    ok: true,
    supabaseConfigured: supabaseConfigured(),
  });
};
