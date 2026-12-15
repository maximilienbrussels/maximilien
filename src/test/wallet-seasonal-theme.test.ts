import { describe, expect, it } from "vitest";
import { buildMemberPassObject, WALLET_THEME_COLOR, WALLET_THEME_HERO } from "@/lib/google-wallet.server";

const input = { memberId: "11111111-1111-4111-8111-111111111111", memberName: "Test", hooiBalance: 3, locale: "fr" as const };

describe("seasonal member pass", () => {
  it("uses the Christmas theme in the Christmas window", () => {
    const o = buildMemberPassObject(input, "1", undefined, new Date("2026-12-20T12:00:00Z"));
    expect(o.hexBackgroundColor).toBe(WALLET_THEME_COLOR.kerst);
    expect(o.messages[0]!.id).toBe("theme_kerst");
    expect(o.messages[0]!.header).toBe("Joyeuses fêtes");
  });
  it("uses the season outside feast days", () => {
    const o = buildMemberPassObject(input, "1", undefined, new Date("2026-07-15T12:00:00Z"));
    expect(o.hexBackgroundColor).toBe(WALLET_THEME_COLOR.zomer);
  });
  it("shows the Christmas engraving at Christmas and the winter one in January", () => {
    const kerst = buildMemberPassObject(input, "1", undefined, new Date("2026-12-20T12:00:00Z"));
    expect(kerst.heroImage.sourceUri.uri).toBe("https://maximilien.brussels/wallet/hero-kerst.jpg");
    const winter = buildMemberPassObject(input, "1", undefined, new Date("2027-01-20T12:00:00Z"));
    expect(winter.heroImage.sourceUri.uri).toBe("https://maximilien.brussels/wallet/hero-winter.jpg");
  });
  it("keeps the standard farm engraving for themes without their own image", () => {
    const o = buildMemberPassObject(input, "1", undefined, new Date("2026-07-15T12:00:00Z"));
    expect(WALLET_THEME_HERO.zomer).toBeUndefined();
    expect(o.heroImage.sourceUri.uri).toContain("wallet-member-hero");
  });
});
