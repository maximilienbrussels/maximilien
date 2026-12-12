import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Publieke status van één boeking, op basis van de referentie uit de mail/URL. */
function maskWord(w: string): string {
  return w.length <= 1 ? w : `${w[0]}${"*".repeat(Math.min(3, w.length - 1))}`;
}
function maskName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/).filter(Boolean).map(maskWord).join(" ");
}
function maskEmail(email: string | null | undefined): string {
  const [local = "", domain = ""] = (email ?? "").split("@");
  if (!domain) return maskWord(local);
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${maskWord(local)}@${maskWord(host)}${tld}`;
}

export const getBookingStatus = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) =>
    z.object({ reference: z.string().min(4).max(40) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { bookingByReference, bookingLabel } = await import("@/lib/booking-payment.server");
    const booking = await bookingByReference(data.reference.toUpperCase());
    if (!booking) return null;
    return {
      reference: booking.reference,
      // Enkel de referentie is gekend: persoonsgegevens altijd gemaskeerd.
      naam: maskName(booking.client_name),
      email: maskEmail(booking.client_email),
      datum: booking.event_date,
      personen: booking.guests_count,
      bedrag_cent: booking.amount_cent,
      status: booking.payment_status,
      formule: bookingLabel(booking.location_id, booking.lang),
    };
  });
