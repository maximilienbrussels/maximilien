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
