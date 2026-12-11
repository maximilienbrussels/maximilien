/**
 * Bepaalt de terugkeer-origin voor betaalpagina's op basis van een vaste lijst
 * vertrouwde hosts. Een vreemde Origin/Referer valt terug op het hoofddomein,
 * zodat niemand betalers na het afrekenen naar een eigen site kan sturen.
 */
export const DEFAULT_SITE_ORIGIN = "https://maximilien.brussels";

export function isTrustedHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === "maximilien.brussels" ||
    h.endsWith(".maximilien.brussels") ||
    h.endsWith(".lovableproject.com") ||
    h.endsWith(".lovable.app") ||
    h === "localhost" ||
    h === "127.0.0.1"
  );
}

export function trustedOrigin(request: Request): string {
  const raw = request.headers.get("origin") ?? request.headers.get("referer");
  if (!raw) return DEFAULT_SITE_ORIGIN;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if ((u.protocol === "https:" || (local && u.protocol === "http:")) && isTrustedHost(u.hostname)) {
      return u.origin;
    }
  } catch {
    /* ongeldige header */
  }
  return DEFAULT_SITE_ORIGIN;
}
