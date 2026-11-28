"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "../env";

// Untyped client (no generated DB types).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: SupabaseClient<any, "public", any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function browserClient(): SupabaseClient<any, "public", any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (!client) client = createBrowserClient<any>(env.supabaseUrl, env.supabaseAnonKey) as SupabaseClient<any, "public", any>;
  return client;
}
