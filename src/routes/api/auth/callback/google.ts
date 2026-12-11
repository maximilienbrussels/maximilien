import { createFileRoute } from "@tanstack/react-router";

/** Legacy Google callback. Managed Google sign-in uses Lovable Cloud instead. */
export const Route = createFileRoute("/api/auth/callback/google")({
  server: {
    handlers: {
      GET: async () =>
        new Response("Deze aanmeldingsroute is vervangen. Gebruik opnieuw de Google-knop op de aanmeldpagina.", {
          status: 410,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        }),
    },
  },
});
