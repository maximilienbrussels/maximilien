/* eslint-disable @typescript-eslint/no-explicit-any */
/** Server-only Cloud data and token verification for imported API routes. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { DataClient } from "./db-types";

function cloudClient(token: string | null): SupabaseClient<Database> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Lovable Cloud server configuration is missing.");

  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (token) headers.set("Authorization", `Bearer ${token}`);
        else if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

export function neonAuthUrl(): string {
  const url = process.env["SUPABASE_URL"] ?? "";
  return url ? `${url.replace(/\/+$/, "")}/auth/v1` : "";
}

export function neonDataApiUrl(): string {
  const url = process.env["SUPABASE_URL"] ?? "";
  return url ? `${url.replace(/\/+$/, "")}/rest/v1` : "";
}

export function dataApiClient(token: string | null): DataClient {
  return cloudClient(token) as unknown as DataClient;
}

export type AuthClaims = { sub: string; email?: string; [key: string]: unknown };

/** Verifies a Cloud access token for raw API handlers; never trusts claims alone. */
export async function verifyAuthToken(token: string): Promise<AuthClaims> {
  const { data, error } = await cloudClient(token).auth.getClaims(token);
  if (error || !data?.claims?.sub) throw new Error("Je sessie is verlopen. Log opnieuw in.");
  return data.claims as AuthClaims;
}
