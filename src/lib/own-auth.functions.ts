import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "./auth-middleware";
import { safeRedirectPath } from "./redirect";

const email = z.string().trim().toLowerCase().email().max(254);
export const getOwnSession = createServerFn({ method: "GET" }).handler(async () => {
  const { requireOwnSession } = await import("./own-session.server");
  try {
    const { user } = await requireOwnSession();
    return { user };
  } catch { return { user: null }; }
});

export const logoutOwnSession = createServerFn({ method: "POST" }).handler(async () => {
  const { clearOwnSession } = await import("./own-session.server");
  await clearOwnSession();
  return { ok: true };
});

export const verifyOwnCode = createServerFn({ method: "POST" })
  .inputValidator(z.object({ email, code: z.string().regex(/^\d{6}$/) }))
  .handler(async ({ data }) => {
    const { guardRate } = await import("./email-guard.server");
    await guardRate("logincode", data.email);
    const auth = await import("./local-auth.server");
    if (!(await auth.consumeLoginCode(data.email, data.code))) throw new Error("Deze code klopt niet of is verlopen.");
    const { user } = await auth.createUser({ email: data.email, emailVerified: true });
    await auth.confirmMailbox(user.id, { keepPassword: false });
    const fresh = await auth.findUserById(user.id);
    if (!fresh) throw new Error("Je account werd niet gevonden.");
    const { publishSession } = await import("./own-session.server");
    await publishSession(await auth.signSession(fresh));
    return { user: fresh };
  });

export const requestOwnMail = createServerFn({ method: "POST" })
  .inputValidator(z.object({ email, kind: z.enum(["magic", "reset", "verify"]), next: z.string().max(2000).optional() }))
  .handler(async ({ data }) => {
    const { guardRate } = await import("./email-guard.server");
    await guardRate(`auth-mail-${data.kind}`, data.email);
    const { sendAuthLink } = await import("./auth-email.server");
    await sendAuthLink(data.kind, data.email, undefined, safeRedirectPath(data.next, "/account"));
    return { ok: true };
  });

export const registerOwnAccount = createServerFn({ method: "POST" })
  .inputValidator(z.object({ email, password: z.string().min(8).max(72), name: z.string().trim().max(160).optional() }))
  .handler(async ({ data }) => {
    const { guardRate } = await import("./email-guard.server");
    await guardRate("auth-register", data.email);
    const auth = await import("./local-auth.server");
    await auth.createUser({ email: data.email, password: data.password, ...(data.name !== undefined ? { name: data.name } : {}) });
    const { sendAuthLink } = await import("./auth-email.server");
    await sendAuthLink("verify", data.email, data.name, "/account");
    // No session until mailbox confirmation. Existing accounts are not modified,
    // and the answer is identical whether or not the address was already known.
    return { user: null, session: null };
  });

export const queryOwnAccount = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator(z.object({ table: z.enum(["profiles", "user_roles"]), columns: z.string().max(400), single: z.boolean() }))
  .handler(async ({ data, context }) => {
    // Browser reads cannot request credential tables or other people's profiles.
    const query = context.supabase.from(data.table).select(data.columns);
    return data.single ? await query.maybeSingle() : await query;
  });