import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const unavailable = () => {
  throw new Error("Accountactivatie wordt gemigreerd. Vraag een beheerder om een nieuwe uitnodiging.");
};

/** Legacy activatie is uitgeschakeld: alleen Cloud kan nieuwe accounts en sessies aanmaken. */
export const requestActivationCode = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({
      email: emailSchema,
      lang: z.enum(["nl", "fr", "en"]).optional(),
      next: z.string().optional(),
    }).parse(d),
  )
  .handler(unavailable);

export const activateAccount = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({
      email: emailSchema,
      code: z.string().trim().regex(/^\d{6}$/),
      password: z.string().min(8).max(72),
      next: z.string().optional(),
    }).parse(d),
  )
  .handler(unavailable);
