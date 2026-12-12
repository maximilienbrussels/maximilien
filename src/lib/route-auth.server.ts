/**
 * Gedeelde bearer-controle voor API-routes (`/api/...`).
 * Routes zijn rechtstreeks oproepbaar, dus elke route die privégegevens leest
 * of schrijft controleert hier zelf de sessie.
 */

export type RouteAuth = { userId: string; email: string | null };

/**
 * Cookie-sessies worden ook bij cross-site verzoeken meegestuurd. Elke
 * wijzigende aanvraag zonder eigen Bearer-token moet dus van onze eigen site komen.
 */
export async function crossSiteRejection(request: Request): Promise<Response | null> {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  if (request.headers.get("authorization")?.startsWith("Bearer ")) return null;
  const blocked = Response.json({ error: "Verzoek geweigerd." }, { status: 403 });
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return blocked;
  const origin = request.headers.get("origin");
  if (!origin) return fetchSite && fetchSite !== "same-origin" && fetchSite !== "none" ? blocked : null;
  const allowed = new Set<string>([new URL(request.url).origin]);
  try {
    const { requestSiteOrigin } = await import("./oauth-urls");
    allowed.add(new URL(requestSiteOrigin(request)).origin);
  } catch {
    /* alleen de eigen URL telt dan */
  }
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    allowed.add(`https://${host}`);
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) allowed.add(`http://${host}`);
  }
  return allowed.has(origin) ? null : blocked;
}

export async function requireRouteAuth(
  request: Request,
): Promise<{ auth: RouteAuth } | { response: Response }> {
  const rejected = await crossSiteRejection(request);
  if (rejected) return { response: rejected };
  try {
    const { requireOwnSession } = await import("./own-session.server");
    const { user } = await requireOwnSession(request);
    return { auth: { userId: user.id, email: user.email } };
  } catch {
    return { response: Response.json({ error: "Je sessie is verlopen." }, { status: 401 }) };
  }
}

/** Zoals requireRouteAuth, maar enkel voor beheerders met volledige rechten (incl. tweede stap). */
export async function requireRouteAdmin(
  request: Request,
): Promise<{ auth: RouteAuth } | { response: Response }> {
  const rejected = await crossSiteRejection(request);
  if (rejected) return { response: rejected };
  let claims: Record<string, unknown>;
  try {
    const { requireOwnSession } = await import("./own-session.server");
    claims = (await requireOwnSession(request)).claims;
  } catch {
    return { response: Response.json({ error: "Je sessie is verlopen." }, { status: 401 }) };
  }
  const userId = String(claims["sub"] ?? claims["userId"] ?? "");
  const { resolveAccess } = await import("@/lib/permission-core.server");
  const access = await resolveAccess({ userId, claims } as never).catch(() => null);
  if (!access?.fullAccess) {
    return { response: Response.json({ error: "Geen toegang." }, { status: 403 }) };
  }
  return { auth: { userId, email: (claims["email"] as string | null) ?? null } };
}
