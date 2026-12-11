import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { orderInputSchema } from "./order-schema";

/** Stuurt een 6-cijferige code naar het e-mailadres van de besteller. */
export const requestOrderEmailCode = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({ email: z.string().trim().toLowerCase().email().max(160), lang: z.enum(["nl", "fr", "en"]).default("nl") })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { guardRate } = await import("./email-guard.server");
    await guardRate("order-code", data.email);
    const { sendOrderEmailCode } = await import("./order-code.server");
    await sendOrderEmailCode(data.email, data.lang);
    return { ok: true as const };
  });

/**
 * Plaatst een afhaalbestelling: server-side prijsberekening, opslag in
 * `orders` + `order_items` en één bevestigingsmail naar het opgegeven adres.
 * Rate-limited per IP zodat de mailer niet als spamrelay kan dienen.
 */
export const createOrder = createServerFn({ method: "POST" })
  .validator((d: unknown) => orderInputSchema.parse(d))
  .handler(async ({ data }) => {
    const { guardRate } = await import("./email-guard.server");
    await guardRate("order", data.email);

    const { consumeOrderEmailCode } = await import("./order-code.server");
    if (!(await consumeOrderEmailCode(data.email, data.email_code))) {
      const msg = { nl: "De code klopt niet of is verlopen. Vraag een nieuwe code aan.", fr: "Le code est incorrect ou expiré. Demande un nouveau code.", en: "The code is incorrect or has expired. Request a new code." };
      throw new Error(msg[data.lang ?? "nl"]);
    }

    const { persistOrder } = await import("./order.server");
    return persistOrder(data);
  });
