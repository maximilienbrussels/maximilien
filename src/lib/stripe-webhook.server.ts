/**
 * Gedeelde verwerking van Stripe-webhooks voor zowel
 * `/api/public/webhooks/stripe` als `/api/stripe/webhook`.
 *
 * Bij `payment_intent.succeeded`:
 *   1. signature is al gevalideerd door de route,
 *   2. betaling + boeking krijgen status `paid` (idempotent),
 *   3. de juiste transactionele mail (donatie / ticket / factuur / winkel)
 *      vertrekt via Brevo en wordt gelogd in `email_logs`.
 */
import type Stripe from "stripe";
import type { MailLanguage, TransactionalInput } from "@/lib/transactional-templates";
import type { PaymentRow } from "@/lib/payments.server";

function metaString(intent: Stripe.PaymentIntent, key: string): string | undefined {
  const value = intent.metadata?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function buildInput(payment: PaymentRow, intent: Stripe.PaymentIntent): TransactionalInput {
  const meta = (payment.metadata ?? {}) as Record<string, unknown>;
  const lang = (["nl", "fr", "en"].includes(payment.lang) ? payment.lang : "nl") as MailLanguage;
  const base: TransactionalInput = {
    template: payment.kind,
    reference: payment.reference,
    lang,
    amountCent: payment.amount_cent,
    vatRate: Number(payment.vat_rate ?? 21),
  };
  const name = payment.customer_name ?? metaString(intent, "customer_name");
  if (name) base.customerName = name;
  if (payment.description) base.subjectName = payment.description;
  if (typeof meta["date"] === "string") base.eventDate = meta["date"];
  if (typeof meta["participant"] === "string") base.participantName = meta["participant"];
  if (Array.isArray(meta["practicalInfo"])) base.practicalInfo = meta["practicalInfo"] as string[];
  if (Array.isArray(meta["items"])) base.items = meta["items"] as NonNullable<TransactionalInput["items"]>;
  if (typeof meta["pickupSlot"] === "string") base.pickupSlot = meta["pickupSlot"];
  if (Array.isArray(meta["openingHours"])) base.openingHours = meta["openingHours"] as string[];
  if (payment.kind === "ticket" && !base.participantName && name) base.participantName = name;
  return base;
}

/**
 * Checkout Session afgerond: koppel de PaymentIntent aan de betaling en de
 * boeking, zodat de gewone `payment_intent.succeeded`-verwerking (statussen +
 * bevestigingsmail) haar werk kan doen. Idempotent.
 */
async function handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
  const meta = session.metadata ?? {};

  // Peter/Meterschap: afronden en certificaat/mail regelen (geen gewone factuur).
  if (meta["kind"] === "sponsorship") {
    const { finalizeSponsorshipForSession } = await import("@/lib/sponsorship.server");
    const subscriptionId =
      typeof session.subscription === "string" ? session.subscription : null;
    await finalizeSponsorshipForSession(session.id, subscriptionId).catch((err) =>
      console.error("[stripe-webhook] sponsorship afronden mislukt", err),
    );
    return;
  }

  // Online gift: Stripe stuurt het betaalbewijs; geen boeking of factuur nodig.
  if (meta["kind"] === "donation") return;

  // Betaalde evenement-inschrijving: plaats definitief bevestigen + mail.
  if (meta["kind"] === "event" && meta["registration_id"]) {
    const { confirmPaidRegistration } = await import("@/lib/event-signup.server");
    await confirmPaidRegistration(meta["registration_id"], session.id).catch((err) =>
      console.error("[stripe-webhook] inschrijving bevestigen mislukt", err),
    );
    return;
  }

  // Gedrukte uitnodigingskaarten: drukopdracht naar de webshopinbox.
  if (meta["kind"] === "invitation") {
    // Precies één drukopdracht per betaalde sessie, ook als Stripe de melding
    // herhaalt. Mislukt de mail, dan komt de sleutel vrij en mag Stripe opnieuw
    // proberen (de fout gaat door naar de aanroeper).
    const { claimOnce, releaseOnce } = await import("@/lib/once.server");
    const key = `invitation-order:${session.id}`;
    if (!(await claimOnce(key))) return;
    try {
      await notifyInvitationOrder(session);
    } catch (err) {
      await releaseOnce(key);
      throw err;
    }
    return;
  }

  // Webshopbestelling: status op `paid`, factuur genereren en mailen.
  if (meta["order_id"]) {
    const orderId = Number(meta["order_id"]);
    if (Number.isFinite(orderId)) {
      const { finalizePaidOrder } = await import("@/lib/order-invoice.server");
      const lang = ["nl", "fr", "en"].includes(String(meta["lang"]))
        ? (meta["lang"] as "nl" | "fr" | "en")
        : "nl";
      const method = session.payment_method_types?.[0] ?? null;
      await finalizePaidOrder({ orderId, paymentMethod: method, lang }).catch((err) =>
        console.error("[stripe-webhook] factuurpijplijn mislukt", err),
      );
    }
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);
  if (!paymentIntentId) return;


  if (meta["payment_id"]) {
    const { attachPaymentIntentToPayment } = await import("@/lib/payments.server");
    await attachPaymentIntentToPayment(meta["payment_id"], paymentIntentId).catch((err) =>
      console.error("[stripe-webhook] payment koppelen mislukt", err),
    );
  }
  if (meta["booking_id"]) {
    const { attachPaymentIntent } = await import("@/lib/booking-payment.server");
    await attachPaymentIntent(meta["booking_id"], paymentIntentId).catch((err) =>
      console.error("[stripe-webhook] boeking koppelen mislukt", err),
    );
  }

  const stripe = (await import("@/lib/stripe.server")).stripeServer();
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  // Een afgeronde checkout is nog geen ontvangen geld (bv. overschrijving):
  // enkel een geslaagde betaling telt. De latere Stripe-melding rondt af.
  if (intent.status !== "succeeded") return;
  await handleStripeEvent({
    type: "payment_intent.succeeded",
    data: { object: intent },
  } as unknown as Stripe.Event);
}

/** Is het geld van deze checkout effectief ontvangen? */
export function isCheckoutSessionPaid(session: {
  payment_status?: string | null;
}): boolean {
  return session.payment_status === "paid";
}

export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    // Enkel `paid` betekent dat het geld binnen is; `complete` alleen niet.
    if (isCheckoutSessionPaid(session)) {
      await handleCheckoutCompleted(session);
    }
    return;
  }

  if (event.type === "payment_intent.succeeded") {
    const intent = event.data.object as Stripe.PaymentIntent;

    // 0. Webshopbestelling via PaymentElement: status op `paid` + factuur.
    const orderId = Number(intent.metadata?.["order_id"]);
    if (Number.isFinite(orderId) && orderId > 0) {
      const { finalizePaidOrder } = await import("@/lib/order-invoice.server");
      const lang = ["nl", "fr", "en"].includes(String(intent.metadata?.["lang"]))
        ? (intent.metadata["lang"] as "nl" | "fr" | "en")
        : "nl";
      await finalizePaidOrder({
        orderId,
        paymentMethod: intent.payment_method_types?.[0] ?? null,
        lang,
      }).catch((err) => console.error("[stripe-webhook] bestelling afronden mislukt", err));
      return;
    }

    // 1. Boeking op PAID zetten (idempotent).
    const { markBookingPaid, sendBookingConfirmation } = await import(
      "@/lib/booking-payment.server"
    );
    const booking = await markBookingPaid(intent.id).catch((err) => {
      console.error("[stripe-webhook] boeking bijwerken mislukt", err);
      return null;
    });

    // 2. Uniforme betaling → transactionele mail.
    const { markPaymentPaid, markPaymentConfirmationSent } = await import("@/lib/payments.server");
    const payment = await markPaymentPaid(intent.id);
    if (!payment) {
      // Geen payments-rij (oudere flow): val terug op de klassieke mail.
      if (booking) await sendBookingConfirmation(booking);
      return;
    }

    const { sendTransactionalEmail } = await import("@/lib/transactional-email.server");
    const result = await sendTransactionalEmail({
      to: payment.customer_email,
      paymentId: payment.id,
      input: buildInput(payment, intent),
    });
    if (result.sent) await markPaymentConfirmationSent(payment.id);
    else console.error("[stripe-webhook] mail mislukt", payment.reference, result.error);
    return;
  }

  if (event.type === "payment_intent.payment_failed") {
    const intent = event.data.object as Stripe.PaymentIntent;
    const { markBookingFailed } = await import("@/lib/booking-payment.server");
    const { markPaymentFailed } = await import("@/lib/payments.server");
    await markBookingFailed(intent.id).catch(() => undefined);
    await markPaymentFailed(intent.id).catch(() => undefined);
  }
}

/** Valideert de signature en verwerkt het event. */
export async function processStripeWebhook(request: Request): Promise<Response> {
  const secret = process.env["STRIPE_WEBHOOK_SECRET"];
  const signature = request.headers.get("stripe-signature");
  if (!secret) {
    console.error(
      "[stripe-webhook] STRIPE_WEBHOOK_SECRET ontbreekt; het event wordt niet verwerkt.",
    );
    return new Response("webhook secret missing", { status: 500 });
  }
  if (!signature) return new Response("missing signature", { status: 400 });

  const raw = await request.text();
  const { stripeClient } = await import("@/lib/booking-payment.server");
  const StripeLib = (await import("stripe")).default;
  const stripe = stripeClient();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      raw,
      signature,
      secret,
      undefined,
      StripeLib.createSubtleCryptoProvider(),
    );
  } catch (err) {
    console.error("[stripe-webhook] ongeldige signature", err);
    return new Response("invalid signature", { status: 401 });
  }

  try {
    await handleStripeEvent(event);
  } catch (err) {
    console.error("[stripe-webhook] verwerking mislukt", event.type, err);
    return new Response("processing error", { status: 500 });
  }

  return Response.json({ received: true });
}

/** Meldt een betaalde bestelling van gedrukte uitnodigingskaarten aan de webshopinbox. */
async function notifyInvitationOrder(session: Stripe.Checkout.Session): Promise<void> {
  const m = session.metadata ?? {};
  const { sendMail } = await import("@/lib/email.server");
  const { escapeHtml } = await import("@/lib/email-shell");
  const { recipientsFor } = await import("@/lib/contact-routes.server");
  const s = session as Stripe.Checkout.Session & {
    collected_information?: { shipping_details?: { name?: string; address?: Stripe.Address } | null } | null;
    shipping_details?: { name?: string; address?: Stripe.Address } | null;
  };
  const ship = s.collected_information?.shipping_details ?? s.shipping_details;
  const a = ship?.address;
  const rows: [string, string][] = [
    ["Aantal kaarten", m["qty"] ?? "?"],
    ["Levering", m["delivery"] === "post" ? "Per post" : "Ophalen op de boerderij"],
    ...(a ? ([["Adres", `${ship?.name ?? ""}, ${a.line1 ?? ""} ${a.line2 ?? ""}, ${a.postal_code ?? ""} ${a.city ?? ""}`]] as [string, string][]) : []),
    ["Klant", `${session.customer_details?.email ?? ""} ${session.customer_details?.phone ?? ""}`],
    ["Taal kaart", m["card_lang"] ?? ""],
    ["Kind | leeftijd | gast", m["card_people"] ?? ""],
    ["Datum en uur", m["card_when"] ?? ""],
    ["Antwoord aan", m["card_rsvp"] ?? ""],
    ["Extra tekst", m["card_note"] ?? ""],
    ["Betaald", `€ ${((session.amount_total ?? 0) / 100).toFixed(2)}`],
  ];
  await sendMail({
    to: await recipientsFor("webshop"),
    subject: `Drukopdracht uitnodigingen — ${m["qty"]} kaarten (${m["delivery"] === "post" ? "post" : "ophalen"})`,
    html: `<h2>Nieuwe bestelling gedrukte uitnodigingen</h2><table cellpadding="6">${rows
      .map(([k, v]) => `<tr><td style="color:#6b6b6b">${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`)
      .join("")}</table><p>Maak de kaarten opnieuw aan in de uitnodigingseditor op /bezoekers/familie met bovenstaande gegevens.</p>`,
    ...(session.customer_details?.email ? { replyTo: session.customer_details.email } : {}),
    kind: "invitation-order",
  });
}
