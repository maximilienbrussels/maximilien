import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cardThemeFor, type CardTheme } from "@/lib/card-theme";
import type { Lang } from "@/lib/i18n";

type L3 = "nl" | "fr" | "en";
const pick = (lang: Lang): L3 => (lang === "fr" || lang === "en" ? lang : "nl");

const COPY = {
  nl: { card: "Mijn klantenkaart", saved: "gespaarde Hoefjes", member: "Lid", tap: "Tik om groot te tonen", scan: "Toon deze code aan de kassa of het veldteam", close: "Sluiten", welcome: "Welkom" },
  fr: { card: "Ma carte fidélité", saved: "Hoefjes épargnés", member: "Membre", tap: "Touchez pour agrandir", scan: "Montrez ce code à la caisse ou à l'équipe", close: "Fermer", welcome: "Bienvenue" },
  en: { card: "My loyalty card", saved: "Hoefjes saved", member: "Member", tap: "Tap to enlarge", scan: "Show this code at the till or to the field team", close: "Close", welcome: "Welcome" },
} as const;

const THEME_NAME: Record<CardTheme["id"], Record<L3, string>> = {
  winter: { nl: "Winter", fr: "Hiver", en: "Winter" },
  lente: { nl: "Lente", fr: "Printemps", en: "Spring" },
  zomer: { nl: "Zomer", fr: "Été", en: "Summer" },
  herfst: { nl: "Herfst", fr: "Automne", en: "Autumn" },
  sinterklaas: { nl: "Sinterklaas", fr: "Saint-Nicolas", en: "Saint Nicholas" },
  kerst: { nl: "Kerst", fr: "Noël", en: "Christmas" },
  halloween: { nl: "Halloween", fr: "Halloween", en: "Halloween" },
  pasen: { nl: "Pasen", fr: "Pâques", en: "Easter" },
  suikerfeest: { nl: "Suikerfeest", fr: "Aïd el-Fitr", en: "Eid al-Fitr" },
  offerfeest: { nl: "Offerfeest", fr: "Aïd el-Adha", en: "Eid al-Adha" },
};

/** Kleurpaar per thema: [achtergrond boven, achtergrond onder, inkt]. */
const PALETTE: Record<CardTheme["id"], [string, string, string]> = {
  winter: ["#e9eef0", "#c9d6dc", "#23343c"],
  lente: ["#f3efd9", "#d9e4b8", "#2f3d1f"],
  zomer: ["#f6e2b3", "#e9b872", "#3a2412"],
  herfst: ["#efd2b4", "#c46a3c", "#2a1810"],
  sinterklaas: ["#b8342a", "#7d1d17", "#fbf1df"],
  kerst: ["#24412f", "#132a1d", "#f4ead2"],
  halloween: ["#30223a", "#160f1d", "#f2b45a"],
  pasen: ["#f4ecd6", "#e5d0e6", "#3b2a42"],
  suikerfeest: ["#1f3a4a", "#0f2230", "#f1d79a"],
  offerfeest: ["#3a2c1c", "#1d150c", "#f1d79a"],
};

/** Getekende motieven (lijntekening, geen emoji). */
function Motif({ id, ink }: { id: CardTheme["id"]; ink: string }) {
  const s = { stroke: ink, fill: "none", strokeWidth: 1.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (id) {
    case "winter":
    case "kerst":
      return (
        <g {...s}>
          <path d="M60 18 L60 70 M38 30 L82 58 M38 58 L82 30" />
          {id === "kerst" && <path d="M150 20 L128 58 H172 Z M150 40 L134 70 H166 Z M150 70 V80" />}
          <path d="M20 88 Q60 78 100 88 T180 88" />
        </g>
      );
    case "lente":
    case "pasen":
      return (
        <g {...s}>
          <path d="M40 80 Q40 50 60 40 M60 40 Q74 46 70 60 Q58 62 60 40 M40 80 Q30 60 18 58 Q22 72 40 80" />
          {id === "pasen" ? <ellipse cx="140" cy="56" rx="18" ry="24" /> : <circle cx="140" cy="40" r="10" />}
          {id === "pasen" && <path d="M123 50 Q132 44 140 50 T157 50 M123 62 Q132 68 140 62 T157 62" />}
        </g>
      );
    case "zomer":
      return (
        <g {...s}>
          <circle cx="150" cy="34" r="14" />
          <path d="M150 12 V6 M172 34 H178 M128 34 H122 M150 56 V62" />
          <path d="M20 84 Q50 60 80 84 M30 84 V70 M50 84 V64 M70 84 V70" />
        </g>
      );
    case "herfst":
    case "halloween":
      return (
        <g {...s}>
          <path d="M40 30 Q62 36 58 62 Q34 60 40 30 Z M40 30 L58 62" />
          <ellipse cx="146" cy="60" rx="24" ry="18" />
          <path d="M146 42 Q148 34 154 32 M134 46 Q132 60 136 74 M158 46 Q160 60 156 74" />
          {id === "halloween" && <path d="M136 56 l5 -4 l5 4 M150 56 l5 -4 l5 4 M138 66 Q146 72 154 66" />}
        </g>
      );
    case "sinterklaas":
      return (
        <g {...s}>
          <path d="M140 76 V38 Q140 20 150 14 Q160 20 160 38 V76 M140 38 H160 M150 24 V32 M146 28 H154" />
          <path d="M30 80 Q40 56 60 60 Q80 64 76 80 M44 62 L40 50" />
        </g>
      );
    case "suikerfeest":
    case "offerfeest":
      return (
        <g {...s}>
          <path d="M150 18 A22 22 0 1 0 166 56 A17 17 0 1 1 150 18 Z" />
          <path d="M40 80 V50 Q50 36 60 50 V80 M50 36 V28" />
          <path d="M100 28 l2 5 l5 0 l-4 3 l2 5 l-5 -3 l-5 3 l2 -5 l-4 -3 l5 0 Z" />
        </g>
      );
  }
}

export function MemberCard({ lang, name, email, hoefjes, payload, memberId }: {
  lang: Lang; name: string | null; email: string | null; hoefjes: number; payload: string; memberId: string;
}) {
  const l = pick(lang);
  const c = COPY[l];
  const [theme, setTheme] = useState<CardTheme | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => setTheme(cardThemeFor(new Date())), []);
  const id = theme?.id ?? "herfst";
  const [top, bottom, ink] = PALETTE[id];
  const snowy = id === "winter" || id === "kerst";

  return (
    <>
      <article
        data-testid="member-card"
        className="relative isolate overflow-hidden rounded-[2rem] p-6 shadow-lg md:p-8"
        style={{ background: `linear-gradient(150deg, ${top}, ${bottom})`, color: ink }}
      >
        <svg aria-hidden viewBox="0 0 200 100" className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-full w-full opacity-35">
          <Motif id={id} ink={ink} />
        </svg>
        {snowy && (
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 motion-reduce:hidden">
            {Array.from({ length: 14 }, (_, i) => (
              <span
                key={i}
                className="absolute top-[-8px] block size-1.5 rounded-full opacity-70 animate-[snowfall_9s_linear_infinite]"
                style={{ left: `${(i * 37) % 100}%`, background: ink, animationDelay: `${(i * 0.7) % 9}s` }}
              />
            ))}
          </div>
        )}
        <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.25em] opacity-80">
              {c.card} · {THEME_NAME[id][l]}
            </p>
            <h2 className="font-serif mt-2 truncate text-3xl italic tracking-tight">{name ?? email ?? c.welcome}</h2>
            {email && name && <p className="mt-1 truncate text-xs opacity-75">{email}</p>}
            <div className="mt-5 flex items-baseline gap-2">
              <span className="font-mono text-5xl">{hoefjes}</span>
              <span className="text-sm opacity-80">{c.saved}</span>
            </div>
            <p className="mt-4 font-mono text-[11px] tracking-[0.2em] opacity-70">
              {c.member} · {memberId.slice(0, 8).toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={c.tap}
            className="flex shrink-0 flex-col items-center gap-2 justify-self-center rounded-2xl bg-[#FAF8F5] p-3 text-[#2a1810] shadow-md transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <QRCodeSVG value={payload} size={120} bgColor="#FAF8F5" fgColor="#2a1810" level="M" />
            <span className="text-[10px] uppercase tracking-[0.2em]">{c.tap}</span>
          </button>
        </div>
      </article>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md bg-[#FAF8F5] text-center">
          <DialogTitle className="font-serif text-2xl italic">{name ?? c.card}</DialogTitle>
          <DialogDescription>{c.scan}</DialogDescription>
          <div className="mx-auto w-full max-w-[340px]">
            <QRCodeSVG value={payload} size={340} bgColor="#FAF8F5" fgColor="#2a1810" level="Q" className="h-auto w-full" />
          </div>
          <p className="font-mono text-xs tracking-[0.2em] text-muted-foreground">{memberId.slice(0, 8).toUpperCase()}</p>
        </DialogContent>
      </Dialog>
    </>
  );
}
