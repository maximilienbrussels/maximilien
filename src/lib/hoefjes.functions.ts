import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-middleware";
import { requirePermission } from "@/lib/portal-permissions";
import type { CheckInResult } from "./hoefjes-ledger.server";
import { correctionSchema } from "./hoefjes-rules";

/** Veldteam scant een klantenkaart: +1 Hoefje, maximaal één keer per dag. */
export const scanMemberCard = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) => z.object({ memberId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<CheckInResult> => {
    await requirePermission(context, "manage_orders");
    const { checkInMember } = await import("./hoefjes-ledger.server");
    const ctx = context as { claims: unknown; userId: string | null };
    const result = await checkInMember(data.memberId, {
      userId: ctx.userId ?? null,
      email: (ctx.claims as { email?: string } | null)?.email ?? null,
    });
    if (!result.ok) return result;
    const { syncMemberBalance } = await import("./wallet-member-sync.server");
    return { ...result, walletSync: await syncMemberBalance(data.memberId) };
  });

export const getHoefjesHistory = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) => z.object({ memberId: z.string().uuid().nullable(), offset: z.number().int().min(0).max(100000) }).parse(d))
  .handler(async ({ data, context }) => {
    await requirePermission(context, "manage_orders");
    const { listHoefjesHistory } = await import("./hoefjes-ledger.server");
    return listHoefjesHistory(data.memberId, data.offset);
  });

export const findHoefjesMembers = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) => z.object({ search: z.string().trim().min(2).max(100) }).parse(d))
  .handler(async ({ data, context }) => {
    await requirePermission(context, "manage_orders");
    const { searchHoefjesMembers } = await import("./hoefjes-ledger.server");
    return searchHoefjesMembers(data.search);
  });

export const correctHoefjes = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .validator((d: unknown) => correctionSchema.parse(d))
  .handler(async ({ data, context }) => {
    await requirePermission(context, "manage_rights");
    const { correctMemberHoefjes } = await import("./hoefjes-ledger.server");
    const result = await correctMemberHoefjes(data, { userId: context.userId, email: context.claims?.email ?? null });
    const { syncMemberBalance } = await import("./wallet-member-sync.server");
    return { ...result, walletSync: await syncMemberBalance(data.memberId) };
  });
