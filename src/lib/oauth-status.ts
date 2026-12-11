/**
 * Browser-helper: welke sociale inlogmethodes zijn effectief geconfigureerd?
 * Zo tonen we nooit een knop die enkel tot een foutmelding leidt.
 */
import { useEffect, useState } from "react";
import type { OAuthProvider } from "@/components/auth/oauth-providers";
import { safeRedirectPath } from "@/lib/redirect";
import { lovable } from "@/integrations/lovable/index";

export type ProviderState = {
  id: OAuthProvider;
  configured: boolean;
  missing: string[];
  startPath: string;
  callbackUrl: string;
};

export type ProvidersReport = {
  origin: string;
  database: boolean;
  providers: ProviderState[];
};

export async function fetchProviderStatus(): Promise<ProvidersReport | null> {
  try {
    const res = await fetch("/api/auth/providers", { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    return (await res.json()) as ProvidersReport;
  } catch {
    return null;
  }
}

/** Lijst met bruikbare providers (leeg tot de status geladen is). */
export function useConfiguredProviders(): {
  ready: boolean;
  available: OAuthProvider[];
  report: ProvidersReport | null;
} {
  const [report, setReport] = useState<ProvidersReport | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchProviderStatus().then((r) => {
      if (!active) return;
      setReport(r);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return {
    ready,
    report,
    available: (report?.providers ?? []).filter((p) => p.configured).map((p) => p.id),
  };
}

/** Starts a supported managed Cloud provider; legacy custom providers are disabled. */
export function startOAuth(
  provider: OAuthProvider,
  next: string,
  _instance?: string,
  _options?: { link?: boolean },
) {
  const destination = safeRedirectPath(next);
  if (provider === "google") {
    void (async () => {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (result.error) throw result.error;
      if (!result.redirected) window.location.assign(destination);
    })().catch(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("error", "oauth_failed");
      url.searchParams.set("provider", "google");
      window.location.assign(url);
    });
    return;
  }

  const url = new URL(window.location.href);
  url.searchParams.set("error", "oauth_failed");
  url.searchParams.set("reason", "provider-niet-ondersteund");
  url.searchParams.set("provider", provider);
  window.location.assign(url);
}
