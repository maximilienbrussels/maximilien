/**
 * E-mailbevestiging voor gastbestellingen: een bestelling wordt pas bewaard
 * (en er gaat pas een bevestigingsmail uit) als de besteller de code uit zijn
 * mailbox invult. Codes zijn apart van inlogcodes, zodat ze nooit aanmelden.
 */
import { consumeToken, mintToken, normalizeEmail } from "./local-auth.server";

type Lang = "nl" | "fr" | "en";
const TTL = 900;

const COPY: Record<Lang, { subject: string; intro: string; hint: string }> = {
  nl: { subject: "Je bestelcode", intro: "Vul deze code in om je bestelling te plaatsen. Ze is 15 minuten geldig.", hint: "Heb jij niets besteld? Dan mag je deze mail negeren." },
  fr: { subject: "Ton code de commande", intro: "Saisis ce code pour passer ta commande. Il est valable 15 minutes.", hint: "Tu n'as rien commandé ? Ignore simplement cet e-mail." },
  en: { subject: "Your order code", intro: "Enter this code to place your order. It is valid for 15 minutes.", hint: "Didn't order anything? You can safely ignore this e-mail." },
};

const key = (email: string, code: string) => `order:${normalizeEmail(email)}:${code.trim()}`;

export async function sendOrderEmailCode(email: string, lang: Lang): Promise<void> {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  const code = String(100000 + (bytes[0]! % 900000));
  const stored = await mintToken({ kind: "code", email, ttlSeconds: TTL, value: key(email, code) });
  if (!stored) throw new Error("Bestellen is tijdelijk niet beschikbaar. Probeer het straks opnieuw.");
  const m = COPY[lang];
  const { shell, escapeHtml } = await import("./email-shell");
  const { sendMail } = await import("./email.server");
  const html = shell({
    preview: `${m.subject}: ${code}`,
    title: m.subject,
    lang,
    body: `<p>${escapeHtml(m.intro)}</p><p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:20px 0">${code}</p><p>${escapeHtml(m.hint)}</p>`,
  });
  await sendMail({ to: normalizeEmail(email), subject: `${m.subject}: ${code}`, html, transactional: true, kind: "order-code" });
}

export async function consumeOrderEmailCode(email: string, code: string): Promise<boolean> {
  return Boolean(await consumeToken(key(email, code), "code"));
}
