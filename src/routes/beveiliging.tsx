import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MLogo } from "@/components/MLogo";
import { neonSupabaseCompat as supabase } from "@/lib/neon-auth-compat";

export const Route = createFileRoute("/beveiliging")({
  ssr: false,
  validateSearch: (s) => z.object({ next: z.string().optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "Account beveiligen — Maximilien" },
      { name: "description", content: "Beveiliging van je Maximilien-account." },
      { property: "og:title", content: "Account beveiligen — Maximilien" },
      { property: "og:description", content: "Beveiliging van je Maximilien-account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityPage,
});

const safeNext = (n?: string) =>
  n && /^\/(?![\/\\])/.test(n) && !n.includes("\\") && !/[\u0000-\u001f]/.test(n) ? n : "/account";

function SecurityPage() {
  const { next } = Route.useSearch();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      if (!data.user) window.location.assign("/auth");
      else setEmail(data.user.email ?? "je account");
    });
  }, []);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-5 px-5 py-10">
      <div className="flex items-center gap-3">
        <MLogo className="size-10" />
        <ShieldCheck className="size-5 text-primary" aria-hidden />
      </div>
      <h1 className="font-display text-2xl">Account beveiligen</h1>
      {email === null ? (
        <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Aangemeld als: <strong>{email}</strong></p>
          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="font-semibold">Extra beveiliging wordt gemigreerd</h2>
            <p className="text-sm text-muted-foreground">
              Passkeys, authenticator-apps en telefoonverificatie uit het oude accountsysteem zijn tijdelijk
              uitgeschakeld. Je Cloud-account blijft veilig aanmelden met je wachtwoord, een e-mailcode of Google.
            </p>
            <p className="text-sm text-muted-foreground">
              Oude passkeys en aangepaste sessietokens worden niet meer gebruikt.
            </p>
          </section>
          <div className="flex flex-wrap gap-2">
            <Button asChild><a href={safeNext(next)}>Verder</a></Button>
            <Button
              variant="outline"
              onClick={() => void supabase.auth.signOut().then(() => window.location.assign("/auth"))}
            >
              Uitloggen
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
