import { seasonFor, type FarmSeason } from "./season";

export type CardFeast = "sinterklaas" | "kerst" | "halloween" | "pasen" | "suikerfeest" | "offerfeest";
export type CardTheme = { kind: "season"; id: FarmSeason } | { kind: "feast"; id: CardFeast };

/** Paaszondag (gregoriaans, Meeus/Jones/Butcher). */
export function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

/** Hijri maand/dag via de Umm al-Qura kalender van de browser/server. */
function hijri(date: Date): { month: number; day: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
      month: "numeric", day: "numeric", timeZone: "Europe/Brussels",
    }).formatToParts(date);
    const month = Number(parts.find((p) => p.type === "month")?.value);
    const day = Number(parts.find((p) => p.type === "day")?.value);
    return Number.isFinite(month) && Number.isFinite(day) ? { month, day } : null;
  } catch {
    return null;
  }
}

function brusselsYmd(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "numeric", day: "numeric", timeZone: "Europe/Brussels",
  }).formatToParts(date);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: n("year"), m: n("month"), d: n("day") };
}

/**
 * Kiest elk jaar automatisch het kaartthema: een feestdag wint van het seizoen.
 * Vensters: Sinterklaas 28 nov–6 dec, Kerst 15–26 dec, Halloween 25–31 okt,
 * Pasen Goede Vrijdag t/m Paasmaandag, Suikerfeest 1–3 Shawwal, Offerfeest 10–13 Dhu al-Hijja.
 */
export function cardThemeFor(date: Date): CardTheme {
  const { y, m, d } = brusselsYmd(date);
  if ((m === 11 && d >= 28) || (m === 12 && d <= 6)) return { kind: "feast", id: "sinterklaas" };
  if (m === 12 && d >= 15 && d <= 26) return { kind: "feast", id: "kerst" };
  if (m === 10 && d >= 25) return { kind: "feast", id: "halloween" };
  const easter = easterSunday(y).getTime();
  const today = Date.UTC(y, m - 1, d);
  const day = 86_400_000;
  if (today >= easter - 2 * day && today <= easter + day) return { kind: "feast", id: "pasen" };
  const h = hijri(date);
  if (h && h.month === 10 && h.day <= 3) return { kind: "feast", id: "suikerfeest" };
  if (h && h.month === 12 && h.day >= 10 && h.day <= 13) return { kind: "feast", id: "offerfeest" };
  return { kind: "season", id: seasonFor(new Date(Date.UTC(y, m - 1, d, 12))) };
}

/**
 * Feestperiode voor de ingetogen winteraccenten op de site: 1 december t/m 6 januari
 * (Brusselse kalender). Bewust korter dan de hele winter, zodat het een attentie blijft.
 */
export function isFestivePeriod(date: Date): boolean {
  const { m, d } = brusselsYmd(date);
  return m === 12 || (m === 1 && d <= 6);
}
