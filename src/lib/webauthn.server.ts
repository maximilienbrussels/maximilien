import "reflect-metadata";

/**
 * Server-only WebAuthn (passkey) helpers. Bundelvriendelijk: alle logica
 * hier importeert dbAdmin lazily binnen de functies die het nodig
 * hebben, zodat dit bestand nooit in een browserbundel terechtkomt.
 */
import { getRequest, getCookie, setCookie, deleteCookie, getRequestHeaders } from "@tanstack/react-start/server";

const CHALLENGE_TTL_SECONDS = 5 * 60;

export async function ensureWebauthnSchema(): Promise<boolean> {
  const { db, hasDatabase } = await import("./neon.server");
  if (!hasDatabase()) throw new Error("Passkeys zijn tijdelijk niet beschikbaar.");
  await db()`select id from public.webauthn_credentials limit 1`;
  await db()`select id from public.webauthn_challenges limit 1`;
  return true;
}

/**
 * Bepaalt rpID/rpName/origin op basis van de lopende aanvraag, zodat
 * passkeys ook correct werken in preview-omgevingen en niet enkel op het
 * canonieke productiedomein.
 */
export async function webauthnContext(): Promise<{ rpID: string; rpName: string; origin: string }> {
  const { requestSiteOrigin } = await import("./oauth-urls");
  const origin = requestSiteOrigin(getRequest());
  const url = new URL(origin);
  const allowed = ["maximilien.brussels", "maximilien.site", "maximilien.app", "localhost", "127.0.0.1"];
  const extra = (process.env["WEBAUTHN_ALLOWED_ORIGINS"] ?? "").split(",").map((v) => v.trim());
  if (!allowed.includes(url.hostname) && !url.hostname.endsWith(".lovable.app") && !extra.includes(origin)) throw new Error("Passkeys zijn op dit adres niet ingesteld.");
  return { rpID: url.hostname, rpName: "Maximilien", origin };

}

/** Slaat een nieuwe challenge op met een korte vervaltijd. */
export async function storeChallenge(opts: {
  challenge: string;
  purpose: "registration" | "authentication";
  email?: string | null;
  userId?: string | null;
}): Promise<void> {
  await ensureWebauthnSchema();
  const { dbAdmin } = await import("@/lib/db-admin.server");
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000).toISOString();
  const { error } = await dbAdmin.from("webauthn_challenges").insert({
    challenge: opts.challenge,
    purpose: opts.purpose,
    email: opts.email ?? null,
    user_id: opts.userId ?? null,
    expires_at: expiresAt,
  });
  if (error) throw error;
  const { origin } = await webauthnContext();
  setCookie(`maximilien_pk_${opts.purpose}`, opts.challenge, { httpOnly: true, secure: origin.startsWith("https://"), sameSite: origin.startsWith("https://") ? "none" : "lax", path: "/", maxAge: CHALLENGE_TTL_SECONDS });
}

/**
 * Haalt de meest recente, niet-verlopen challenge op voor een bepaald doel
 * en verwijdert daarna alle challenges met hetzelfde doel/identificatie
 * (eenmalig gebruik).
 */
export async function consumeChallenge(opts: {
  purpose: "registration" | "authentication";
  email?: string | null;
  userId?: string | null;
}): Promise<string | null> {
  const challenge = getCookie(`maximilien_pk_${opts.purpose}`);
  if (!challenge) return null;
  const { db } = await import("./neon.server");
  const rows = await db()`delete from public.webauthn_challenges where challenge = ${challenge} and purpose = ${opts.purpose} and user_id = ${opts.userId ?? null}::uuid and expires_at > now() returning challenge` as { challenge: string }[];
  deleteCookie(`maximilien_pk_${opts.purpose}`, { path: "/" });
  return rows[0]?.challenge ?? null;

}

/**
 * Eenmalig verbruik op basis van de exacte challenge-waarde uit het antwoord
 * van de browser. Werkt voor inloggen met en zonder e-mailadres.
 */
export async function consumeChallengeValue(
  challenge: string,
  purpose: "registration" | "authentication",
): Promise<string | null> {
  if (!challenge || getCookie(`maximilien_pk_${purpose}`) !== challenge) return null;
  const { db } = await import("./neon.server");
  const rows = await db()`delete from public.webauthn_challenges where challenge = ${challenge} and purpose = ${purpose} and expires_at > now() returning challenge` as { challenge: string }[];
  deleteCookie(`maximilien_pk_${purpose}`, { path: "/" });
  return rows[0]?.challenge ?? null;

}

/** Leest de challenge uit clientDataJSON (base64url) van een WebAuthn-antwoord. */
export function challengeFromResponse(response: unknown): string {
  try {
    const raw = (response as { response?: { clientDataJSON?: string } }).response?.clientDataJSON;
    if (!raw) return "";
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4)));
    return typeof json.challenge === "string" ? json.challenge : "";
  } catch {
    return "";
  }
}
