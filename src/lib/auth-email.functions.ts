import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-middleware";
import { normalizeMailLang } from "./email-copy";

const notifyInput = (d: unknown) =>
  z.object({ lang: z.enum(["nl", "fr", "en"]).optional() }).parse(d ?? {});

/** Beveiligingsmelding na een geslaagde wachtwoordwijziging (sjabloon 8). */
export const notifyPasswordChanged = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator(notifyInput)
  .handler(async ({ data, context }) => {
    const claims = context.claims as { email?: string; name?: string } | null;
    const email = (claims?.email ?? "").trim();
    if (!email) return { ok: true as const };
    const { sendSecurityNotice } = await import("./auth-email.server");
    await sendSecurityNotice("passwordChanged", email, claims?.name, normalizeMailLang(data.lang));
    return { ok: true as const };
  });

/** Welkomstmail na de eerste bevestigde aanmelding; maximaal één keer per adres. */
export const notifyWelcome = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator(notifyInput)
  .handler(async ({ data, context }) => {
    const claims = context.claims as { email?: string; name?: string } | null;
    const email = (claims?.email ?? "").trim();
    if (!email) return { ok: true as const };
    const { claimWelcomeMail } = await import("./welcome-mail.server");
    if (!(await claimWelcomeMail(email))) return { ok: true as const };
    const { sendSecurityNotice } = await import("./auth-email.server");
    await sendSecurityNotice("welcome", email, claims?.name, normalizeMailLang(data.lang));
    return { ok: true as const };
  });

/** Tijdelijk een Brevo-sleutel instellen om live verzending te testen (preview/dev). */
export const setBrevoKeyForSession = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) => z.object({ key: z.string().trim().min(10).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    const { resolveAccess } = await import("./permission-core.server");
    const access = await resolveAccess({ userId: context.userId, claims: context.claims });
    if (!access.fullAccess) throw new Error("Geen toegang.");
    const server = await import("./auth-email.server");
    if (!(await server.isPreviewEnvironment())) {
      throw new Error("Dit kan enkel in preview of lokale ontwikkeling.");
    }
    const { setBrevoKeyOverride } = await import("./brevo-override.server");
    setBrevoKeyOverride(data.key);
    return { ok: true as const };
  });
