import { getRequestHeaders } from "@tanstack/react-start/server";
import { checkRateLimit, checkStrictRateLimit, clientIdentifier } from "./rate-limit.server";

type Limit = { max: number; window: number };

/**
 * Limieten die een geheim beschermen (wachtwoord, 6-cijferige code). Deze
 * falen gesloten en tellen per e-mailadres strenger dan per IP, omdat
 * meerdere medewerkers hetzelfde netwerk delen.
 */
type StrictLimit = { email: Limit; ip: Limit; daily?: number; invalidateCodes?: boolean };

const STRICT_LIMITS: Record<string, StrictLimit> = {
  login: { email: { max: 10, window: 600 }, ip: { max: 40, window: 600 } },
  logincode: {
    email: { max: 5, window: 900 },
    ip: { max: 30, window: 900 },
    daily: 30,
    invalidateCodes: true,
  },
  activatiecode: {
    email: { max: 5, window: 900 },
    ip: { max: 30, window: 900 },
    daily: 30,
    invalidateCodes: true,
  },
};

/**
 * Per-sleutel limieten. Verzendbuckets mogen 5 mails per uur; het controleren
 * van de 6-cijferige inlogcode heeft een eigen, ruimere sleutel ("logincode")
 * omdat een bezoeker meerdere pogingen mag doen zonder de mailer te belasten —
 * maar strak genoeg om brute force op 6 cijfers uit te sluiten.
 */
const LIMITS: Record<string, Limit> = {};

/** Standaard: maximaal 5 inzendingen per 10 minuten per IP én per e-mailadres. */
const DEFAULT_LIMIT: Limit = { max: 5, window: 600 };


/** Strikte rate-limit per IP én per e-mailadres, zodat de mailer geen spamrelay wordt. */
export async function guardRate(bucket: string, email: string) {
  const ip = clientIdentifier(
    new Headers(getRequestHeaders() as unknown as Record<string, string>),
  );
  const strict = STRICT_LIMITS[bucket];
  if (strict) {
    const mail = email.toLowerCase();
    const okIp = await checkStrictRateLimit(bucket, ip, strict.ip.max, strict.ip.window);
    const okMail = await checkStrictRateLimit(
      `${bucket}-email`,
      mail,
      strict.email.max,
      strict.email.window,
    );
    const okDay = strict.daily
      ? await checkStrictRateLimit(`${bucket}-day`, mail, strict.daily, 86400)
      : true;
    if (!okIp || !okMail || !okDay) {
      if (strict.invalidateCodes && (!okMail || !okDay)) {
        // Te veel foute pogingen: openstaande codes vervallen, zodat raden zinloos wordt.
        const { invalidateLoginCodes } = await import("./local-auth.server");
        await invalidateLoginCodes(mail).catch(() => undefined);
      }
      throw new Error("Te veel pogingen na elkaar. Probeer het over enkele minuten opnieuw.");
    }
    return;
  }
  const { max, window } = LIMITS[bucket] ?? DEFAULT_LIMIT;
  const okIp = await checkRateLimit(bucket, ip, max, window);
  const okMail = await checkRateLimit(`${bucket}-email`, email.toLowerCase(), max, window);
  if (!okIp || !okMail) throw new Error("Te veel aanvragen na elkaar. Probeer straks opnieuw.");
}
