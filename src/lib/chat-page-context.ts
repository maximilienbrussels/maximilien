/**
 * Paginacontext voor de chat. Het pad dat de browser meestuurt komt nooit zelf
 * in de opdracht aan het taalmodel terecht: het wordt enkel gebruikt om één
 * van de vaste, door ons geschreven omschrijvingen te kiezen.
 */
const SECTIONS: Record<string, string> = {
  webshop: "de webshop",
  product: "de webshop",
  boeking: "de boekingspagina voor een bezoek",
  adoptie: "de pagina over dieren adopteren",
  steun: "de pagina over de boerderij steunen",
  contact: "de contactpagina",
  klantenkaart: "de klantenkaart met Hoefjes",
  "mijn-hoefjes": "de klantenkaart met Hoefjes",
  academy: "de Academie",
  academie: "de Academie",
  partners: "de partnerpagina",
  "word-partner": "de pagina over partner worden",
  verhuur: "de pagina over verhuur",
  vakantiestages: "de pagina over vakantiestages",
  "wie-zijn-we": "de pagina over het team",
  bezoekers: "de bezoekersinformatie",
  informatie: "de praktische informatie",
  betrokkenheid: "de pagina over meehelpen",
  qr: "de pagina van een dier",
  account: "de accountpagina",
};

const LANGS = new Set(["nl", "fr", "en"]);

/** Geeft een vaste omschrijving van het sitedeel terug, of null als het pad onbekend is. */
export function chatPageContext(route: unknown): string | null {
  if (typeof route !== "string" || route.length > 200 || !route.startsWith("/")) return null;
  const parts = route.split("/").filter(Boolean).map((p) => p.toLowerCase());
  const first = parts[0];
  if (first === undefined) return "de startpagina";
  const key = LANGS.has(first) ? parts[1] : first;
  if (key === undefined) return "de startpagina";
  return Object.hasOwn(SECTIONS, key) ? (SECTIONS[key] ?? null) : null;
}
