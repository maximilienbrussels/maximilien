/**
 * Browser-helper: welke sociale inlogmethodes zijn effectief geconfigureerd?
 * Zo tonen we nooit een knop die enkel tot een foutmelding leidt.
 */
import { useEffect, useState } from "react";
import type { OAuthProvider } from "@/components/auth/oauth-providers";
import { safeRedirectPath } from "@/lib/redirect";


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

/** Uses the original same-origin provider routes, never the managed OAuth broker. */
export function startOAuth(provider: OAuthProvider, next: string, instance?: string, options?: { link?: boolean }) {
  if (!["google", "github", "mastodon", "bluesky", "rout"].includes(provider)) return;
  const url = new URL(`/api/auth/${provider}`, window.location.origin);
  url.searchParams.set("next", safeRedirectPath(next));
  if (instance) url.searchParams.set(provider === "bluesky" ? "handle" : "instance", instance);
  if (options?.link) url.searchParams.set("link", "1");
  window.location.assign(url.toString());
}
