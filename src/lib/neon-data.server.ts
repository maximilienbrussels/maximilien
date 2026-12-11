import type { DataClient } from "./db-types";
import { verifySession, sessionState, findUserById } from "./local-auth.server";
export type AuthClaims = { sub: string; email?: string; [key: string]: unknown };
export async function verifyAuthToken(token: string): Promise<AuthClaims> {
  const claims = await verifySession(token);
  if (await sessionState(claims) !== "active" || !(await findUserById(claims.sub))) {
    throw new Error("Je sessie is verlopen. Log opnieuw in.");
  }
  return claims;
}
export function dataApiClient(_token: string | null): DataClient {
  throw new Error("Gebruik de gecontroleerde gebruikerscontext voor privégegevens.");
}
export function neonAuthUrl() { return ""; }
export function neonDataApiUrl() { return ""; }
