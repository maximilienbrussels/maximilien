import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().email().max(254);


/** Legacy activatie is uitgeschakeld: alleen Cloud kan nieuwe accounts en sessies aanmaken. */
export const requestActivationCode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      email: emailSchema,
      lang: z.enum(["nl", "fr", "en"]).optional(),
      next: z.string().optional(),
    }).parse(d),
  )
   .handler(async ({ data }) => {
    const { guardRate } = await import("./email-guard.server");
    await guardRate("auth-activation", data.email);
    const { isWhitelistedEmail } = await import("./activation.server");
    if (await isWhitelistedEmail(data.email)) {
      const { sendTeamLoginCode } = await import("./auth-email.server");
      const result = await sendTeamLoginCode(data.email, undefined, data.lang ?? "nl", data.next ?? "/auth");
      if (!result.delivered) throw new Error("De mailverzending is nog niet ingesteld. Probeer later opnieuw.");
    }
    return { ok: true };
  });

export const activateAccount = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      email: emailSchema,
      code: z.string().trim().regex(/^\d{6}$/),
      password: z.string().min(8).max(72),
      next: z.string().optional(),
    }).parse(d),
  )
   .handler(async ({ data }) => {
    const { guardRate } = await import("./email-guard.server");
    await guardRate("activatiecode", data.email);
    const { isWhitelistedEmail } = await import("./activation.server");
    const auth = await import("./local-auth.server");
    if (!(await isWhitelistedEmail(data.email)) || !(await auth.consumeLoginCode(data.email, data.code))) throw new Error("De activatiecode klopt niet of is verlopen.");
    const { user } = await auth.createUser({ email: data.email, emailVerified: true });
    await auth.confirmMailbox(user.id, { keepPassword: false });
    await auth.setPassword(user.id, data.password);
    const fresh = await auth.findUserById(user.id);
    if (!fresh) throw new Error("Je account werd niet gevonden.");
    const { publishSession } = await import("./own-session.server");
    return { token: await publishSession(await auth.signSession(fresh)), user: fresh };
  });
