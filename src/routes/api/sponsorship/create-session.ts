import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

/**
 * Peter/Meterschap: maakt een Stripe Checkout Session (subscription) aan.
 * Het bedrag komt altijd uit SPONSOR_TIERS op de server, nooit uit de browser.
 */
const schema = z.object({
  animalId: z.number().int().positive().nullable(),
  /** Enkel nog aanvaard voor oudere browsers; de server negeert deze waarde. */
  animalName: z.string().max(120).optional(),
  tierId: z.string().min(1).max(40),
  sponsorName: z.string().min(2).max(120),
  sponsorEmail: z.string().email().max(160),
  lang: z.enum(["nl", "fr", "en"]).default("nl"),
});

export const Route = createFileRoute("/api/sponsorship/create-session")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { checkRateLimit, clientIdentifier } = await import("@/lib/rate-limit.server");
        const ip = clientIdentifier(request.headers);
        if (!(await checkRateLimit("sponsorship-session", ip, 15, 3600))) {
          return Response.json({ error: "rate_limited" }, { status: 429 });
        }

        let input: z.infer<typeof schema>;
        try {
          input = schema.parse(await request.json());
        } catch {
          return Response.json({ error: "invalid_input" }, { status: 400 });
        }

        const { stripeConfigured, stripeServer } = await import("@/lib/stripe.server");
        if (!stripeConfigured()) {
          return Response.json({ error: "stripe_not_configured" }, { status: 503 });
        }

        const { tierById, createPendingSponsorship, attachSessionToSponsorship } = await import(
          "@/lib/sponsorship.server"
        );
        const tier = tierById(input.tierId);
        if (!tier || tier.legacy) return Response.json({ error: "unknown_tier" }, { status: 400 });

        // Het tarief moet bij het dier horen en de naam komt uit de dierenlijst:
        // wat de browser als dier/naam meestuurt, wordt niet vertrouwd.
        const { resolveSponsorTarget } = await import("@/lib/sponsor-tiers");
        let animal: { id: number; name: string; species: string } | null = null;
        if (input.animalId !== null) {
          try {
            const { db } = await import("@/lib/neon.server");
            const rows = (await db()`
              select id, name, species from animals where id = ${input.animalId} limit 1`) as {
              id: number;
              name: string;
              species: string;
            }[];
            animal = rows[0] ? { ...rows[0], id: Number(rows[0].id) } : null;
          } catch (error) {
            console.error("[sponsorship] dier opzoeken mislukt:", error);
            return Response.json({ error: "unavailable" }, { status: 503 });
          }
        }
        const target = resolveSponsorTarget({
          tierId: tier.id,
          lang: input.lang,
          animalId: input.animalId,
          animal,
        });
        if (!target.ok) return Response.json({ error: target.reason }, { status: 400 });

        const { pathFor, subPathFor } = await import("@/lib/routes-i18n");
        const { trustedOrigin } = await import("@/lib/safe-origin");
        const origin = trustedOrigin(request);
        const pagePath = subPathFor("support", input.lang, "sponsor") || pathFor("support", input.lang);

        try {
          const sponsorship = await createPendingSponsorship({
            animalId: target.animalId,
            animalName: target.animalName,
            tier,
            sponsorName: input.sponsorName,
            sponsorEmail: input.sponsorEmail,
            lang: input.lang,
          });

          const successUrl = `${origin}${pagePath}?status=success&session_id={CHECKOUT_SESSION_ID}`;
          const cancelUrl = `${origin}${pagePath}?status=cancelled`;

          const session = await stripeServer().checkout.sessions.create({
            mode: "subscription",
            customer_email: input.sponsorEmail,
            locale: input.lang,
            line_items: [
              {
                quantity: 1,
                price_data: {
                  currency: "eur",
                  unit_amount: tier.amountCents,
                  recurring: { interval: tier.interval },
                  product_data: {
                    name: `Peter/Meterschap — ${target.animalName}`,
                    description: tier.label[input.lang],
                  },
                },
              },
            ],
            metadata: {
              kind: "sponsorship",
              sponsorship_id: sponsorship.id,
              animal_name: target.animalName,
              tier: tier.id,
              lang: input.lang,
            },
            subscription_data: {
              metadata: {
                kind: "sponsorship",
                sponsorship_id: sponsorship.id,
              },
            },
            success_url: successUrl,
            cancel_url: cancelUrl,
          });

          await attachSessionToSponsorship(sponsorship.id, session.id);

          return Response.json({ url: session.url, sessionId: session.id });
        } catch (err) {
          console.error("[sponsorship] sessie aanmaken mislukt", err);
          return Response.json(
            { error: err instanceof Error ? err.message : "stripe_error" },
            { status: 500 },
          );
        }
      },
    },
  },
});
