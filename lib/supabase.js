'use strict';

const { createClient } = require('@supabase/supabase-js');

let cached = null;

/**
 * Service-role client (bypasses RLS). Server-only — never expose the key.
 * Works with today's open anon policies and after they are removed.
 */
function getServiceClient() {
  if (cached) return cached;

  const url =
    process.env.SUPABASE_URL ||
    process.env.O2_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.O2_SUPABASE_SERVICE_ROLE_KEY ||
    '';

  if (!url || !key) return null;

  cached = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cached;
}

function supabaseConfigured() {
  return !!getServiceClient();
}

module.exports = { getServiceClient, supabaseConfigured };
