import { describe, expect, it } from "vitest";
import { checkInMember } from "@/lib/hoefjes-ledger.server";

describe("Hoefjes check-in", () => {
  it("weigert dat een medewerker zichzelf een Hoefje geeft", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    await expect(checkInMember(id, { userId: id.toUpperCase(), email: null })).rejects.toThrow(
      "zichzelf",
    );
  });
});

describe("Hoefjes-correctie", () => {
  it("weigert dat een beheerder zijn eigen saldo aanpast", async () => {
    const { correctMemberHoefjes } = await import("@/lib/hoefjes-ledger.server");
    const id = "22222222-2222-4222-8222-222222222222";
    await expect(
      correctMemberHoefjes(
        { memberId: id, amount: 50, reason: "test", operationId: "33333333-3333-4333-8333-333333333333" },
        { userId: id.toUpperCase(), email: null },
      ),
    ).rejects.toThrow("eigen Hoefjes-saldo");
  });
});
