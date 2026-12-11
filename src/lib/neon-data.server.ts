/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server-only dataclient voor serverfuncties.
 *
 * LET OP: voor ingelogde gebruikers is dit de directe databaseclient ZONDER
 * RLS (zie `dataApiClient`). Elke serverfunctie moet dus zelf rechten en
 * eigenaarschap controleren (requirePermission / filter op userId).
 *
 * De token komt uit de Authorization-header van de serverFn-aanvraag
 * (gezet door `attachAuthToken` in src/lib/auth-token-attacher.ts).
 */
import { NeonPostgrestClient } from "@neondatabase/postgrest-js";

import type { DataClient } from "./db-types";
import { DEFAULT_NEON_AUTH_URL } from "./neon-auth-url";
import { dbAdmin } from "./db-admin.server";

const dbAdminLazy = (): DataClient => dbAdmin;

/** Auth-basis-URL van Neon Auth (server-side variant met VITE-fallback). */
export function neonAuthUrl(): string {
  return (
    process.env["NEON_AUTH_URL"] ||
    (import.meta.env["VITE_NEON_AUTH_URL"] as string | undefined) ||
    DEFAULT_NEON_AUTH_URL
  ).replace(/\/+$/, "");
}

/** Data API-URL; afgeleid uit de auth-URL wanneer niet expliciet gezet. */
export function neonDataApiUrl(): string {
  const explicit =
    process.env["NEON_DATA_API_URL"] ||
    (import.meta.env["VITE_NEON_DATA_API_URL"] as string | undefined);
  if (explicit) return explicit.replace(/\/+$/, "");
  const auth = neonAuthUrl();
  return auth.replace(".neonauth.", ".apirest.").replace(/\/auth$/, "/rest/v1");
}

/** Data API-client met een vaste bearer token (gebruiker of anoniem). */
export function dataApiClient(token: string | null): DataClient {
  // Onze sessietokens zijn zelf ondertekend (HS256, zonder `kid`). De Neon
  // Data API weigert die ("missing key id"). Voor ingelogde gebruikers gaan
  // queries daarom via de directe databaseclient; de rechten worden in elke
  // server function al gecontroleerd (requirePermission / eq userId).
  if (token && process.env["NEON_USE_DATA_API"] !== "true") {
    return dbAdminLazy();
  }
  // Enkel de lichte PostgREST-client: het volledige neon-js-pakket bundelt een
  // auth-bibliotheek met bekende lekken die deze app niet gebruikt.
  const authFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };
  return new NeonPostgrestClient({
    dataApiUrl: neonDataApiUrl(),
    options: { global: { fetch: authFetch } },
  } as unknown as ConstructorParameters<typeof NeonPostgrestClient>[0]) as unknown as DataClient;
}

export type AuthClaims = { sub: string; email?: string; [key: string]: unknown };

/**
 * Valideert de sessietoken. De token is door onszelf ondertekend (HS256);
 * lukt die controle niet, dan is de gebruiker niet aangemeld.
 */
export async function verifyAuthToken(token: string): Promise<AuthClaims> {
  const { verifySession, sessionState } = await import("./local-auth.server");
  let claims: Awaited<ReturnType<typeof verifySession>>;
  try {
    claims = await verifySession(token);
  } catch {
    throw new Error("Je sessie is verlopen. Log opnieuw in.");
  }
  // Ook een correct ondertekende token is ongeldig zodra de sessie werd
  // ingetrokken (afmelden, wachtwoord of e-mailadres gewijzigd). Is de
  // databank onbereikbaar, dan weigeren we: fail-closed.
  if ((await sessionState(claims)) !== "active") {
    throw new Error("Je sessie is verlopen. Log opnieuw in.");
  }
  return claims as AuthClaims;
}

