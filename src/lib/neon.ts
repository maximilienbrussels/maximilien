/**
 * Browser data compatibility for imported call sites.
 *
 * This module retains its old export names, but all data and authentication
 * now use Lovable Cloud. No legacy session token is read or forwarded.
 */
import { supabase } from "@/integrations/supabase/client";
import type { QueryBuilder } from "@/lib/db-types";

const cloudUrl = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ?? "";
export const NEON_AUTH_URL: string = cloudUrl ? `${cloudUrl}/auth/v1` : "";
export const NEON_DATA_API_URL: string = cloudUrl ? `${cloudUrl}/rest/v1` : "";

type CloudDataClient = {
  from: (table: string) => QueryBuilder;
  rpc: (fn: string, args?: Record<string, unknown>) => unknown;
};

export function getNeonClient(): CloudDataClient {
  return supabase as unknown as CloudDataClient;
}
