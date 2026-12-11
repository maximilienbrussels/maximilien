/**
 * Public, read-only Lovable Cloud client for server functions.
 *
 * Anonymous access is limited by table grants and row-level policies. Never
 * use this client for private records or writes.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { DataClient } from "@/lib/db-types";

export function publicClient(): DataClient {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Lovable Cloud public read configuration is missing.");

  const client = createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });

  return client as unknown as DataClient;
}

/** Fixed organisation id used by the imported farm application. */
export const ORG_ID = 1;
