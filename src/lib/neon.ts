import { NeonPostgrestClient } from "@neondatabase/postgrest-js";
import { DEFAULT_NEON_AUTH_URL } from "./neon-auth-url";
import { readSessionToken } from "./neon-auth-compat";

/**
 * Enkel nog de Data API. Authenticatie gebeurt volledig in eigen beheer
 * (Postgres + bcrypt + JWT, zie local-auth.server.ts): er is géén externe
 * auth-provider meer.
 */
export const NEON_AUTH_URL: string =
  (import.meta.env["VITE_NEON_AUTH_URL"] as string | undefined) ?? DEFAULT_NEON_AUTH_URL;

export const NEON_DATA_API_URL: string =
  (import.meta.env["VITE_NEON_DATA_API_URL"] as string | undefined) ??
  NEON_AUTH_URL.replace(".neonauth.", ".apirest.").replace(/\/auth\/?$/, "/rest/v1");

type NeonClient = NeonPostgrestClient;

let instance: NeonClient | null = null;

/**
 * Lazy client for the Data API only. Uses the lightweight PostgREST package:
 * the full neon-js SDK bundles an auth library whose chunks crash the browser
 * at start-up ("Cannot access 'APIError' before initialization").
 */
export function getNeonClient(): NeonClient {
  if (!instance) {
    const authFetch: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      const token = typeof window === "undefined" ? null : readSessionToken();
      if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
      return fetch(input, { ...init, headers });
    };
    instance = new NeonPostgrestClient({
      dataApiUrl: NEON_DATA_API_URL,
      options: { global: { fetch: authFetch } },
    } as unknown as ConstructorParameters<typeof NeonPostgrestClient>[0]);
  }
  return instance;
}
