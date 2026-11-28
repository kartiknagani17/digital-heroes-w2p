import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, serverEnv } from "../env";

/**
 * Service-role client. Bypasses RLS — only used in server code paths that have
 * already authorised the caller (order creation after server-side pricing,
 * proof approval logging, print-file generation, storage of production files).
 */
// Untyped (no generated DB types): rows are typed at the call site.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cached: SupabaseClient<any, "public", any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function adminClient(): SupabaseClient<any, "public", any> {
  if (!cached) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    cached = createClient<any, "public", any>(env.supabaseUrl, serverEnv().serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}
