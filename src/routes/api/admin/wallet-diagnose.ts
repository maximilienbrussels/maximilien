/** GET /api/admin/wallet-diagnose — Wallet-configuratie stap voor stap testen (beheerders). */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/admin/wallet-diagnose")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { guardApiRoute } = await import("@/lib/route-permission.server");
        const guard = await guardApiRoute(request, "manage_settings");
        if ("response" in guard) return guard.response;
        const { diagnoseWallet } = await import("@/lib/wallet-diagnose.server");
        const result = await diagnoseWallet();
        return Response.json(result, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
