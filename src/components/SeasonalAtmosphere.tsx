import { useEffect, useState } from "react";
import { isFestivePeriod } from "@/lib/card-theme";

/** Waar tijdens de feestperiode (1 dec – 6 jan), pas na hydratie zodat SSR gelijk blijft. */
export function useFestivePeriod(): boolean {
  const [festive, setFestive] = useState(false);
  useEffect(() => setFestive(isFestivePeriod(new Date())), []);
  return festive;
}

// Vaste posities: geen willekeur bij het renderen, dus stabiel en voorspelbaar.
const FLAKES = [
  { left: 4, size: 5, delay: 0, dur: 17 }, { left: 12, size: 4, delay: 6, dur: 21 },
  { left: 21, size: 6, delay: 2, dur: 15 }, { left: 30, size: 4, delay: 9, dur: 19 },
  { left: 39, size: 5, delay: 4, dur: 22 }, { left: 48, size: 4, delay: 11, dur: 18 },
  { left: 57, size: 6, delay: 1, dur: 16 }, { left: 66, size: 4, delay: 7, dur: 20 },
  { left: 74, size: 5, delay: 3, dur: 23 }, { left: 83, size: 4, delay: 10, dur: 17 },
  { left: 91, size: 6, delay: 5, dur: 19 }, { left: 97, size: 4, delay: 8, dur: 21 },
] as const;

/**
 * Enkele trage sneeuwvlokjes bovenaan de publieke site tijdens de feestperiode.
 * Ingetogen gehouden: twaalf vlokjes, alleen in de bovenste schermhelft, ze stoppen
 * vanzelf na twee rondes, vangen nooit een klik en blijven weg bij "minder beweging".
 */
export function SeasonalAtmosphere() {
  const festive = useFestivePeriod();
  if (!festive) return null;
  return (
    <div aria-hidden data-testid="festive-snow" className="site-snow motion-reduce:hidden">
      {FLAKES.map((f) => (
        <span
          key={f.left}
          className="site-snow-flake"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            animationDelay: `${f.delay}s`,
            animationDuration: `${f.dur}s`,
          }}
        />
      ))}
      <FestiveSleigh />
    </div>
  );
}

/**
 * Kerstmuts die bij het openen op de hoorn van het logo valt, met de pompon naar achteren. Getekend in de
 * coördinaten van het logobestand (347×249), dus leg hem met `absolute inset-0`
 * over een logo van om het even welke grootte.
 */
export function FestiveHat() {
  const festive = useFestivePeriod();
  if (!festive) return null;
  return (
    <svg
      aria-hidden
      data-testid="festive-hat"
      viewBox="0 0 347 249"
      className="festive-hat pointer-events-none absolute inset-0 size-full overflow-visible"
    >
      <g transform="translate(21 24) scale(1.25) translate(-21 -24)">
        <path className="festive-hat-cloth" d="M41 75 14 36C3 19 11 4 30-5c26-12 58-7 73 10l-9 13C84 8 73 5 66 9l7 10Z" />
        <path className="festive-hat-fur" d="M73 19 41 75" />
        <circle className="festive-hat-pompon" cx="101" cy="14" r="13" />
      </g>
    </svg>
  );
}

const SLEIGH_SEEN_KEY = "festive-sleigh-seen";

/**
 * Slee met rendieren die één keer per bezoek hoog over de pagina glijdt, van rechts
 * naar links. Daarna blijft hij weg tot het volgende bezoek; nooit bij "minder beweging".
 */
export function FestiveSleigh() {
  const festive = useFestivePeriod();
  const [flying, setFlying] = useState(false);
  useEffect(() => {
    if (!festive) return;
    try {
      if (window.sessionStorage.getItem(SLEIGH_SEEN_KEY)) return;
      window.sessionStorage.setItem(SLEIGH_SEEN_KEY, "1");
    } catch {
      return;
    }
    setFlying(true);
  }, [festive]);
  if (!flying) return null;
  return (
    <div
      aria-hidden
      data-testid="festive-sleigh"
      className="site-sleigh motion-reduce:hidden"
      onAnimationEnd={() => setFlying(false)}
    />
  );
}

/** Laagje sneeuw dat op de bovenrand van de voettekst ligt. */
export function FestiveSnowCap() {
  const festive = useFestivePeriod();
  if (!festive) return null;
  return (
    <svg
      aria-hidden
      data-testid="festive-snowcap"
      viewBox="0 0 1200 22"
      preserveAspectRatio="none"
      className="site-snowcap"
    >
      <path d="M0 22V13C70 4 130 3 210 9s130 8 220 1S600 0 700 7s180 9 280 2 160-6 220 2v11Z" />
    </svg>
  );
}
