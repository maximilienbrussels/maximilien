/** Ondertekent een anonieme Academy-poging zodat enkel de starter ze kan bijwerken. */
import { createHmac, timingSafeEqual } from "node:crypto";

function secret(): string | null {
  return process.env["AUTH_JWT_SECRET"] || process.env["JWT_SECRET"] || null;
}

export function signPoging(id: string): string | null {
  const s = secret();
  if (!s) return null;
  return createHmac("sha256", s).update(`academy-poging:${id}`).digest("base64url");
}

export function verifyPoging(id: string, token: string): boolean {
  const expected = signPoging(id);
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
