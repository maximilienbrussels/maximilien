import badgeNl from "@/assets/google-wallet/add-to-google-wallet-nl.svg";
import badgeFr from "@/assets/google-wallet/add-to-google-wallet-fr.svg";
import badgeEn from "@/assets/google-wallet/add-to-google-wallet-en.svg";

export type WalletBadgeLocale = "nl" | "fr" | "en";

const BADGE: Record<WalletBadgeLocale, { src: string; alt: string }> = {
  nl: { src: badgeNl, alt: "Toevoegen aan Google Wallet" },
  fr: { src: badgeFr, alt: "Ajouter à Google Wallet" },
  en: { src: badgeEn, alt: "Add to Google Wallet" },
};

/**
 * Officiële "Add to Google Wallet"-badge (ongewijzigd bestand van Google, per taal).
 * Niet hertekenen, inkleuren of bijsnijden: de merkrichtlijnen eisen het origineel
 * met vrije ruimte eromheen en een hoogte van minstens 48px.
 */
export function GoogleWalletBadge({ locale = "nl", className = "" }: { locale?: string; className?: string }) {
  const badge = BADGE[locale === "fr" || locale === "en" ? locale : "nl"];
  return (
    <img
      src={badge.src}
      alt={badge.alt}
      width={199}
      height={55}
      decoding="async"
      draggable={false}
      className={`block h-[55px] w-auto select-none ${className}`}
    />
  );
}
