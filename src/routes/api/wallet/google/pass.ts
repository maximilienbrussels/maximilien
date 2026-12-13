import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const schema = z.object({
  memberId: z.string().uuid(),
  memberName: z.string().min(1).max(120).default("Lid"),
  hooiBalance: z.number().int().min(0).max(1_000_000).default(0),
  tier: z.string().min(1).max(60).optional(),
  locale: z.enum(["nl", "fr", "en"]).default("nl"),
});

export const Route = createFileRoute("/api/wallet/google/pass")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { requireRouteAuth } = await import("@/lib/route-auth.server");
        const result = await requireRouteAuth(request);
        if ("response" in result) return result.response;
        let input: z.infer<typeof schema>;
        try {
          input = schema.parse(await request.json());
        } catch {
          return Response.json({ error: "invalid_input" }, { status: 400 });
        }

        // Cookie and Bearer identities share the same server-side ownership guard.
        if (result.auth.userId.toLowerCase() !== input.memberId.toLowerCase()) {
          return Response.json({ error: "forbidden" }, { status: 403 });
        }

        const { readWalletCredentials, createMemberSaveUrl, WalletKeyError } = await import(
          "@/lib/google-wallet.server"
        );

        try {
        const creds = readWalletCredentials();
        if (!creds) {
          return Response.json(
            {
              error: "wallet_not_configured",
              message:
                "Google Wallet secrets niet geconfigureerd (GOOGLE_WALLET_ISSUER_ID / GOOGLE_WALLET_CLIENT_EMAIL / GOOGLE_WALLET_KEY).",
            },
            { status: 503, headers: { "Cache-Control": "private, no-store" } },
          );
        }

          let publicProfileUrl: string | undefined;
          try {
            const { ensureProfile } = await import("@/lib/public-profile.server");
            const profile = await ensureProfile(input.memberId);
            if (profile.is_public && /^[A-Za-z0-9_-]{4,64}$/.test(profile.public_id)) {
              publicProfileUrl = `https://maximilien.brussels/${input.locale}/u/${profile.public_id}`;
            }
          } catch {
            // Profiel onbereikbaar: pas zonder profiellink uitgeven.
          }
          const { ensureMemberProfile } = await import("@/lib/member-profile.server");
          await ensureMemberProfile(input.memberId).catch(() => false);
          const { db } = await import("@/lib/neon.server");
          const rows = await db()`select coalesce(hoefjes_balance, 0) as balance,
            coalesce(nullif(trim(concat_ws(' ', first_name, last_name)), ''), full_name, 'Maximilien') as name
            from profiles where id = ${input.memberId}::uuid limit 1` as { balance: number; name: string }[];
          const member = rows[0];
          if (!member) return Response.json({ error: "member_not_found" }, { status: 404 });
          const passInput = { memberId: input.memberId, memberName: member.name, hooiBalance: Number(member.balance), locale: input.locale };
          const saveUrl = await createMemberSaveUrl(
            publicProfileUrl ? { ...passInput, publicProfileUrl } : passInput,
            creds,
          );
          return Response.json({ success: true, saveUrl }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          if (err instanceof WalletKeyError) {
            console.error("[Wallet Error] Invalid cryptographic key structure");
            return Response.json({ error: "wallet_not_configured", message: "Google Wallet is tijdelijk niet beschikbaar. De sleutelconfiguratie moet worden gecontroleerd." }, { status: 503, headers: { "Cache-Control": "no-store" } });
          }
          console.error("[Wallet Error] Pass generation failed");
          return Response.json(
            { error: "signing_failed", message: "Kon de pas niet ondertekenen." },
            { status: 500, headers: { "Cache-Control": "private, no-store" } },
          );
        }
      },
    },
  },
});
