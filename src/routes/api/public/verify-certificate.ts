import { createFileRoute } from "@tanstack/react-router";
import {
  isCertificateToken,
  lookupCertificate,
  redactForUnsignedCode,
} from "@/lib/verify.server";

/**
 * Publiek, niet-geauthenticeerd endpoint voor echtheidscontrole van een
 * certificaat. Aanvaardt `?id=`, `?number=` of `?code=` (token of leesbare
 * code). Het onraadbare token geeft de volledige gegevens; een leesbare code
 * zonder geldige handtekening (`?sig=`) enkel een afgekorte naam, zonder score.
 */
export const Route = createFileRoute("/api/public/verify-certificate")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const value =
          url.searchParams.get("id") ??
          url.searchParams.get("number") ??
          url.searchParams.get("code") ??
          "";

        let result: Awaited<ReturnType<typeof lookupCertificate>> = {
          valid: false,
          reason: "invalid_format",
        };
        const headers = {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          // Persoonsgegevens: nooit in een gedeelde cache bewaren.
          "cache-control": "no-store",
        };
        const byToken = isCertificateToken(value);
        if (!byToken) {
          // Leesbare codes zijn af te lopen: strikte limiet per IP.
          const { checkStrictRateLimit, clientIdentifier } = await import(
            "@/lib/rate-limit.server"
          );
          const allowed = await checkStrictRateLimit(
            "verify-code",
            clientIdentifier(request.headers),
            30,
            3600,
          );
          if (!allowed) {
            return new Response(JSON.stringify({ valid: false, reason: "rate_limited" }), {
              status: 429,
              headers,
            });
          }
        }
        try {
          result = await lookupCertificate(value);
          if (!byToken && result.valid) {
            const sig = url.searchParams.get("sig") ?? "";
            const { verifyCertSignature } = await import("@/lib/academy-sig.server");
            const signed = sig ? await verifyCertSignature(result.code, sig) : false;
            if (!signed) result = redactForUnsignedCode(result);
          }
        } catch {
          result = { valid: false, reason: "not_found" };
        }

        return new Response(JSON.stringify(result), { status: 200, headers });
      },
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "GET, OPTIONS",
            "access-control-allow-headers": "content-type",
          },
        }),
    },
  },
});
