import { NavHeader } from "@/components/NavHeader";
import { RoutBadge } from "@/components/RoutBadge";
import { useT, type Lang } from "@/lib/i18n";
import { ExternalLink, KeyRound, ShieldCheck, Code2 } from "lucide-react";

type Copy = { eyebrow: string; title: string; lede: string; points: { title: string; body: string }[]; cta: string; code: string };

const COPY: Record<"nl" | "fr" | "en", Copy> = {
  nl: {
    eyebrow: "Partner · Digitale identiteit",
    title: "Waarom Maximilien kiest voor ROUT",
    lede: "Op onze site kun je inloggen met ROUT: één Belgische digitale identiteit voor al je accounts. Zo hoef je geen extra wachtwoord te onthouden en weten wij dat je echt bent wie je zegt.",
    points: [
      { title: "Eén identiteit, overal", body: "Log in bij Maximilien met je bestaande ROUT-account, zonder apart wachtwoord." },
      { title: "Open standaarden", body: "ROUT werkt met OpenID Connect en PKCE: een open, bewezen manier van veilig inloggen." },
      { title: "Privacy by design", body: "Je deelt alleen wat nodig is: naam en e-mail. Geen advertentietracking." },
    ],
    cta: "Bekijk ons geverifieerd ROUT-profiel",
    code: "Broncode op GitHub",
  },
  fr: {
    eyebrow: "Partenaire · Identité numérique",
    title: "Pourquoi Maximilien choisit ROUT",
    lede: "Sur notre site, vous pouvez vous connecter avec ROUT : une identité numérique belge pour tous vos comptes. Pas de mot de passe supplémentaire, et une identité vérifiée.",
    points: [
      { title: "Une identité, partout", body: "Connectez-vous à Maximilien avec votre compte ROUT existant, sans mot de passe séparé." },
      { title: "Standards ouverts", body: "ROUT utilise OpenID Connect et PKCE : une méthode ouverte et éprouvée de connexion sécurisée." },
      { title: "Vie privée dès la conception", body: "Vous ne partagez que le nécessaire : nom et e-mail. Aucun pistage publicitaire." },
    ],
    cta: "Voir notre profil ROUT vérifié",
    code: "Code source sur GitHub",
  },
  en: {
    eyebrow: "Partner · Digital identity",
    title: "Why Maximilien chose ROUT",
    lede: "On our site you can sign in with ROUT: one Belgian digital identity for all your accounts. No extra password to remember, and a verified identity.",
    points: [
      { title: "One identity, everywhere", body: "Sign in to Maximilien with your existing ROUT account, no separate password." },
      { title: "Open standards", body: "ROUT uses OpenID Connect with PKCE: an open, proven way to sign in securely." },
      { title: "Privacy by design", body: "You only share what is needed: name and email. No advertising tracking." },
    ],
    cta: "See our verified ROUT profile",
    code: "Source code on GitHub",
  },
};

const ICONS = [KeyRound, Code2, ShieldCheck];

export function RoutPage() {
  const { lang } = useT();
  const c = COPY[(lang === "fr" || lang === "en" ? lang : "nl") as "nl" | "fr" | "en"];
  void (lang as Lang);
  return (
    <div className="min-h-screen bg-[color:var(--surface-page)]">
      <NavHeader />
      <main className="mx-auto max-w-4xl px-4 py-14">
        <p className="text-xs uppercase tracking-[0.25em] text-primary">{c.eyebrow}</p>
        <h1 className="font-serif mt-4 text-5xl italic tracking-tight text-[color:var(--color-terracotta)]">{c.title}</h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground">{c.lede}</p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {c.points.map((p, i) => {
            const Icon = ICONS[i] ?? ShieldCheck;
            return (
              <section key={p.title} className="rounded-3xl border border-border bg-card p-6">
                <Icon className="size-6 text-primary" aria-hidden />
                <h2 className="font-serif mt-3 text-xl">{p.title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
              </section>
            );
          })}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <RoutBadge />
          <a href="https://rout.be/maximilien.brussels" target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm underline">
            {c.cta} <ExternalLink className="size-3.5" aria-hidden />
          </a>
          <a href="https://github.com/routbe/main" target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm underline">
            {c.code} <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
      </main>
    </div>
  );
}
