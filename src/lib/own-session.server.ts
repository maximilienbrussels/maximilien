import { useSession, getRequest, setResponseHeader } from "@tanstack/react-start/server";
import * as awaitOriginHelpers from "./oauth-urls";
import { sessionSecret, verifySession, sessionState, findUserById } from "./local-auth.server";

function config() {
  const password = sessionSecret();
  if (!password) throw new Error("Aanmelden is tijdelijk niet ingesteld.");
  const { requestSiteOrigin } = awaitOriginHelpers;
  const url = new URL(requestSiteOrigin(getRequest()));
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  return {
    name: "maximilien_session_v2", password, maxAge: 7 * 24 * 3600,
    cookie: { httpOnly: true, secure: !local, sameSite: local ? "lax" as const : "none" as const, path: "/" },
  };
}

/** Only the server can read or replace the encrypted cookie. */
export async function publishSession(token: string) {
  await verifySession(token);
  const session = await useSession<{ token: string }>(config());
  await session.update({ token });
  setResponseHeader("Cache-Control", "private, no-store");
  return "cookie-session";
}

export async function requireOwnSession(request?: Request) {
  const session = await useSession<{ token: string }>(config());
  const header = request?.headers.get("authorization");
  const token = session.data.token || (header?.startsWith("Bearer ") ? header.slice(7).trim() : "");
  if (!token) throw new Error("Niet aangemeld.");
  const claims = await verifySession(token);
  if (await sessionState(claims) !== "active") throw new Error("Je sessie is verlopen.");
  const user = await findUserById(claims.sub);
  if (!user) throw new Error("Je account werd niet gevonden.");
  setResponseHeader("Cache-Control", "private, no-store");
  return { claims, user, token };
}

export async function clearOwnSession() {
  const session = await useSession<{ token: string }>(config());
  const token = session.data.token;
  if (token) {
    const { revokeSessionToken } = await import("./local-auth.server");
    await revokeSessionToken(token);
  }
  await session.clear();
  setResponseHeader("Cache-Control", "private, no-store");
}