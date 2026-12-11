import { createFileRoute } from "@tanstack/react-router";
import { registrationSchema } from "@/lib/event-signup.functions";

/** Betalend evenement: plaats 30 min. vasthouden en doorsturen naar Stripe. */
export const Route = createFileRoute("/api/events/checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { checkRateLimit, clientIdentifier } = await import("@/lib/rate-limit.server");
        if (!(await checkRateLimit("event-checkout", clientIdentifier(request.headers), 15, 3600))) {
          return Response.json({ error: "rate_limited" }, { status: 429 });
        }
        const parsed = registrationSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "invalid_input" }, { status: 400 });
        const data = parsed.data;
        if (data.website_hp?.trim()) return Response.json({ error: "invalid_input" }, { status: 400 });

        const { stripeConfigured, stripeServer } = await import("@/lib/stripe.server");
        if (!stripeConfigured()) return Response.json({ error: "stripe_not_configured" }, { status: 503 });

        const { registerAtomic, sendRegistrationMail, PENDING_MINUTES } = await import("@/lib/event-signup.server");
        const res = await registerAtomic({ ...data, paid: true });
        if (!res.ok) {
          // Een bestaande inschrijving verraden we niet: zelfde neutrale antwoord als bij succes.
          // Een bestaande inschrijving verraden we niet: zelfde antwoord als een nieuwe betaalde inschrijving.
          if (res.reason === "duplicate") {
            if (res.wouldBe === "waitlist") return Response.json({ status: "waitlist" });
            if (res.wouldBe === "full") return Response.json({ error: "full" }, { status: 409 });
            return Response.json({ status: "payment_mail" });
          }
          return Response.json({ error: res.reason }, { status: 409 });
        }
        if (res.status === "waitlist") {
          await sendRegistrationMail(res.id, "waitlist").catch(() => undefined);
          return Response.json({ status: "waitlist" });
        }

        const { trustedOrigin } = await import("@/lib/safe-origin");
        const origin = trustedOrigin(request);
        const back =
          data.returnPath && /^\/[a-z0-9/_-]*$/i.test(data.returnPath) && !data.returnPath.startsWith("//")
            ? data.returnPath
            : "/";
        const title = res.event[`title_${data.lang}` as const] || res.event.title_nl;
        const session = await stripeServer().checkout.sessions.create({
          mode: "payment",
          customer_email: data.email,
          locale: data.lang,
          expires_at: Math.floor(Date.now() / 1000) + PENDING_MINUTES * 60,
          line_items: [
            {
              quantity: data.seats,
              price_data: {
                currency: "eur",
                unit_amount: res.event.price_cents,
                product_data: { name: `${title} — ${res.event.event_date}` },
              },
            },
          ],
          metadata: { kind: "event", registration_id: res.id, lang: data.lang },
          success_url: `${origin}${back}?inschrijving=betaald`,
          cancel_url: `${origin}${back}?inschrijving=geannuleerd`,
        });
        // De betaallink gaat per mail naar het opgegeven adres, zodat het antwoord
        // niet verraadt of dit adres al ingeschreven was.
        if (!session.url) return Response.json({ error: "generic" }, { status: 502 });
        const { sendPaymentLinkMail } = await import("@/lib/event-signup.server");
        await sendPaymentLinkMail(res.id, session.url);
        return Response.json({ status: "payment_mail" });
      },
    },
  },
});
