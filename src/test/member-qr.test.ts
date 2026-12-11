import { describe, expect, it } from "vitest";
import { parseMemberPayload } from "@/lib/member-qr";

const id = "3f2b8c1e-9a4d-4b7e-8c21-5d6e7f809a1b";
describe("klantenkaart-QR", () => {
  it("herkent de klantenkaartcode", () => {
    expect(parseMemberPayload(`fermemaximilien:customer:${id}`)).toBe(id);
  });
  it("weigert afhaal- en certificaatcodes", () => {
    expect(parseMemberPayload("AB12CD")).toBeNull();
    expect(parseMemberPayload(`https://maximilien.brussels/scan?orderId=${id}&token=x`)).toBeNull();
  });
  it("weigert een gemanipuleerd lidnummer", () => {
    expect(parseMemberPayload("fermemaximilien:customer:1 or 1=1")).toBeNull();
  });
});
