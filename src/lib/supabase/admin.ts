import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, getSupabaseServiceRoleKey } from "./config";

/**
 * Server-only admin Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * Used exclusively by inbound webhook handlers that authenticate via hashed x-webhook-key.
 * Never import this file from client components.
 */
export function createAdminSupabaseClient(): SupabaseClient | null {
  const pub = getSupabasePublicConfig();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!pub || !serviceKey) return null;

  return createClient(pub.url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
