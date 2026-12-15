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
    </div>
  );
}

/** Klein gouden sterretje bij het logo tijdens de feestperiode. */
export function FestiveSpark({ className = "" }: { className?: string }) {
  const festive = useFestivePeriod();
  if (!festive) return null;
  return (
    <svg aria-hidden data-testid="festive-spark" viewBox="0 0 12 12" className={`festive-spark size-3 ${className}`}>
      <path d="M6 0c.5 3.4 2.6 5.5 6 6-3.4.5-5.5 2.6-6 6-.5-3.4-2.6-5.5-6-6 3.4-.5 5.5-2.6 6-6Z" fill="currentColor" />
    </svg>
  );
}
