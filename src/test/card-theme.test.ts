import { describe, expect, it } from "vitest";
import { cardThemeFor, easterSunday } from "@/lib/card-theme";

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe("cardThemeFor", () => {
  it("Sinterklaas op 5 december", () => expect(cardThemeFor(at("2026-12-05"))).toEqual({ kind: "feast", id: "sinterklaas" }));
  it("Kerst op 24 december", () => expect(cardThemeFor(at("2026-12-24")).id).toBe("kerst"));
  it("Halloween op 31 oktober", () => expect(cardThemeFor(at("2027-10-31")).id).toBe("halloween"));
  it("Pasen 2027 valt op 28 maart", () => {
    expect(easterSunday(2027).toISOString().slice(0, 10)).toBe("2027-03-28");
    expect(cardThemeFor(at("2027-03-29")).id).toBe("pasen");
  });
  it("Suikerfeest 2027 (1 Shawwal, ca. 9-10 maart)", () => expect(cardThemeFor(at("2027-03-10")).id).toBe("suikerfeest"));
  it("gewone dagen volgen het seizoen", () => {
    expect(cardThemeFor(at("2027-01-20"))).toEqual({ kind: "season", id: "winter" });
    expect(cardThemeFor(at("2027-07-15"))).toEqual({ kind: "season", id: "zomer" });
    expect(cardThemeFor(at("2027-10-10"))).toEqual({ kind: "season", id: "herfst" });
  });
});

import { isFestivePeriod } from "@/lib/card-theme";
describe("festive period for the site accents", () => {
  it("runs from 1 December through 6 January", () => {
    expect(isFestivePeriod(new Date("2026-11-30T12:00:00Z"))).toBe(false);
    expect(isFestivePeriod(new Date("2026-12-01T12:00:00Z"))).toBe(true);
    expect(isFestivePeriod(new Date("2027-01-06T12:00:00Z"))).toBe(true);
    expect(isFestivePeriod(new Date("2027-01-07T12:00:00Z"))).toBe(false);
  });
});
