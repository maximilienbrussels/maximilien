/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Compatibility surface kept for the imported application.
 *
 * Authentication is owned by Lovable Cloud. The historical custom JWT storage
 * and token issuance are intentionally gone. The data methods retain the
 * source's loose query-builder types while using the same Cloud client.
 */
import { supabase } from "@/integrations/supabase/client";
import type { QueryBuilder } from "@/lib/db-types";

export const neonAuthCompat = supabase.auth;

// Invalidate the imported custom-session storage once; Cloud owns the session.
if (typeof window !== "undefined") {
  try {
    window.localStorage.removeItem("maximilien.session");
  } catch {
    // Storage can be unavailable in private browsing; the old token is still unused.
  }
}

const cloudData = supabase as unknown as {
  from: (table: string) => unknown;
  rpc: (fn: string, args?: Record<string, unknown>) => unknown;
};

export const neonSupabaseCompat = {
  auth: supabase.auth,
  from: (table: string): QueryBuilder => cloudData.from(table) as QueryBuilder,
  rpc: (fn: string, args?: Record<string, unknown>) =>
    cloudData.rpc(fn, args) as Promise<{ data: any; error: any }>,
  channel: supabase.channel.bind(supabase),
  removeChannel: supabase.removeChannel.bind(supabase),
};
