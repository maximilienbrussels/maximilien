/**
 * Gedeelde bearer-controle voor API-routes (`/api/...`).
 * Routes zijn rechtstreeks oproepbaar, dus elke route die privégegevens leest
 * of schrijft controleert hier zelf de sessie.
 */

export type RouteAuth = { userId: string; email: string | null };

export async function requireRouteAuth(
  request: Request,
): Promise<{ auth: RouteAuth } | { response: Response }> {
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
