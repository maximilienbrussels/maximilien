import { z } from "zod";

/** Stable operation ID makes retrying a correction safe after a lost response. */
export const correctionSchema = z.object({
  memberId: z.string().uuid(),
  operationId: z.string().uuid(),
  amount: z.number().int().min(-1000).max(1000).refine((n) => n !== 0),
  reason: z.string().trim().min(5).max(500),
});
export type HoefjesCorrection = z.infer<typeof correctionSchema>;

export function correctedBalance(balance: number, amount: number): number {
  const next = balance + amount;
  if (!Number.isSafeInteger(next) || next < 0) throw new Error("Insufficient Hoefjes");
  return next;
}