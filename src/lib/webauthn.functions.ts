import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-middleware";

const unavailable = () => {
  throw new Error("Passkeys worden na de accountmigratie opnieuw ingeschakeld. Gebruik je wachtwoord of Google.");
};

export const startPasskeyRegistration = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .handler(unavailable);

export const finishPasskeyRegistration = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) =>
    z.object({
      response: z.record(z.string(), z.unknown()),
      deviceName: z.string().trim().max(80).optional(),
    }).parse(d),
  )
  .handler(unavailable);

export const startPasskeyLogin = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ email: z.string().trim().toLowerCase().email().max(254).optional() }).parse(d),
  )
  .handler(unavailable);

export const finishPasskeyLogin = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({
      email: z.string().trim().toLowerCase().email().max(254).optional(),
      response: z.record(z.string(), z.unknown()),
    }).parse(d),
  )
  .handler(unavailable);

export const listMyPasskeys = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async (): Promise<Array<{
    id: string;
    device_name: string | null;
    transports: string[] | null;
    backed_up: boolean | null;
    created_at: string;
    last_used_at: string | null;
  }>> => []);

export const deleteMyPasskey = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(unavailable);

export const renameMyPasskey = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) =>
    z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(60) }).parse(d),
  )
  .handler(unavailable);
