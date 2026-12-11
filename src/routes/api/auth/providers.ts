import { createFileRoute } from "@tanstack/react-router";

/** Public, secret-free list of authentication providers supported by Cloud. */
export const Route = createFileRoute("/api/auth/providers")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const providers = [
          {
            id: "google" as const,
            configured: true,
            missing: [],
            startPath: "managed",
            callbackUrl: `${origin}/~oauth/callback`,
          },
          ...(["github", "mastodon", "bluesky", "rout"] as const).map((id) => ({
            id,
            configured: false,
            missing: ["NOT_SUPPORTED_BY_LOVABLE_CLOUD"],
            startPath: "",
            callbackUrl: "",
          })),
        ];
        return new Response(JSON.stringify({ origin, database: true, providers }), {
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      },
    },
  },
});
