import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/auth/providers")({ server: { handlers: {
  GET: async ({ request }) => {
    const { hasDatabase } = await import("@/lib/neon.server");
    const { sessionSecret } = await import("@/lib/local-auth.server");
    const { siteOrigin, googleConfigured } = await import("@/lib/google-oauth.server");
    const { githubCredentials } = await import("@/lib/social-oauth.server");
    const { routConfigured } = await import("@/lib/rout-oidc.server");
    const origin = siteOrigin(request);
    const ready = hasDatabase() && Boolean(sessionSecret());
    const configured = { google: ready && googleConfigured(), github: ready && Boolean(githubCredentials()), mastodon: ready, bluesky: ready, rout: ready && routConfigured() };
    return Response.json({ origin, database: hasDatabase(), providers:
      (["google", "github", "mastodon", "bluesky", "rout"] as const).map((id) => ({ id, configured: configured[id], missing: configured[id] ? [] : ["configuration_required"], startPath: `/api/auth/${id}`, callbackUrl: `${origin}/api/auth/callback/${id}` }))
    }, { headers: { "Cache-Control": "no-store" } });
  },
} } });
