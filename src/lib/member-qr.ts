/** Klantenkaart-QR: `fermemaximilien:customer:<uuid>` (site, account en Google Wallet). */
const MEMBER_RE = /^fermemaximilien:customer:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Geeft het lidnummer terug als de gescande tekst een klantenkaart is, anders null. */
export function parseMemberPayload(text: string): string | null {
  const m = MEMBER_RE.exec(text.trim());
  return m ? m[1]!.toLowerCase() : null;
}

/** Hoefjes per dagbezoek; maximaal één keer per lid per Brusselse kalenderdag. */
export const CHECKIN_HOEFJES = 1;
