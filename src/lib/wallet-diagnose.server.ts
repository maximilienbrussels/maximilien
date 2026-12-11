/**
 * Stapsgewijze Google Wallet-diagnose zonder ooit sleutelwaarden te tonen.
 * Elke stap logt "[wallet-diagnose]" zodat Vercel-logs de oorzaak tonen.
 */
import { readWalletCredentials, signRs256, MEMBER_CLASS_SUFFIX } from "@/lib/google-wallet.server";

type Step = { step: string; ok: boolean; detail: string };

const CLASSES: Array<[string, string]> = [
  ["loyaltyClass", MEMBER_CLASS_SUFFIX],
  ["eventTicketClass", "maximilien_event_v1"],
  ["giftCardClass", "maximilien_gift_v1"],
];

export async function diagnoseWallet(): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  const add = (step: string, ok: boolean, detail: string) => {
    steps.push({ step, ok, detail });
    console[ok ? "log" : "error"](`[wallet-diagnose] ${ok ? "OK" : "FOUT"} ${step}: ${detail}`);
  };

  const env = {
    issuer: Boolean(process.env["GOOGLE_WALLET_ISSUER_ID"]),
    email: Boolean(process.env["GOOGLE_WALLET_CLIENT_EMAIL"] || process.env["GOOGLE_SERVICE_ACCOUNT_EMAIL"]),
    key: Boolean(process.env["GOOGLE_WALLET_KEY"] || process.env["GOOGLE_WALLET_PRIVATE_KEY"]),
  };
  add("variabelen", env.email && env.key,
    `issuer-id ${env.issuer ? "ingesteld" : "standaardwaarde"}, e-mail ${env.email ? "aanwezig" : "ONTBREEKT (GOOGLE_WALLET_CLIENT_EMAIL)"}, sleutel ${env.key ? "aanwezig" : "ONTBREEKT (GOOGLE_WALLET_PRIVATE_KEY)"}`);

  let creds: ReturnType<typeof readWalletCredentials> = null;
  try {
    creds = readWalletCredentials();
    const pem = creds?.privateKey ?? "";
    const complete = /-----BEGIN PRIVATE KEY-----/.test(pem) && /-----END PRIVATE KEY-----/.test(pem);
    add("sleutel lezen", Boolean(creds) && complete,
      !creds ? "sleutel of e-mail ongeldig of ontbrekend"
      : complete ? `volledige sleutel, service account ${creds.clientEmail}`
      : "sleutel is onvolledig (BEGIN- of END-regel ontbreekt): plak het volledige JSON-bestand opnieuw");
    if (!complete) return { ok: false, steps };
  } catch (e) {
    add("sleutel lezen", false, e instanceof Error ? e.message : "sleutel onleesbaar");
  }
  if (!creds) return { ok: false, steps };

  let accessToken = "";
  try {
    const now = Math.floor(Date.now() / 1000);
    const assertion = await signRs256({
      iss: creds.clientEmail, scope: "https://www.googleapis.com/auth/wallet_object.issuer",
      aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600,
    }, creds.privateKey);
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
    if (res.ok && body.access_token) {
      accessToken = body.access_token;
      add("Google-aanmelding", true, "Google aanvaardt sleutel en e-mail");
    } else {
      const hint = body.error === "invalid_grant"
        ? "sleutel hoort niet bij dit service-account-e-mailadres, of de sleutel is ingetrokken: maak een nieuwe JSON-sleutel aan"
        : "controleer service account";
      add("Google-aanmelding", false, `${res.status} ${body.error ?? ""} ${body.error_description ?? ""} — ${hint}`.trim());
    }
  } catch (e) {
    add("Google-aanmelding", false, e instanceof Error ? e.message : "netwerkfout");
  }
  if (!accessToken) return { ok: false, steps };

  for (const [type, suffix] of CLASSES) {
    const id = `${creds.issuerId}.${suffix}`;
    try {
      const res = await fetch(`https://walletobjects.googleapis.com/walletobjects/v1/${type}/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000),
      });
      const detail = res.ok ? "bereikbaar"
        : res.status === 403 ? "403: service account heeft geen Developer/Admin-rechten in de Wallet Console voor deze issuer"
        : res.status === 404 ? "404: klasse bestaat niet onder deze issuer"
        : `HTTP ${res.status}`;
      add(`klasse ${suffix}`, res.ok, detail);
    } catch (e) {
      add(`klasse ${suffix}`, false, e instanceof Error ? e.message : "netwerkfout");
    }
  }
  return { ok: steps.every((s) => s.ok), steps };
}
