import { afterEach, describe, expect, it, vi } from "vitest";

import { MFA_MAX_AGE_SECONDS, mfaDone } from "@/lib/permission-core.server";
import { resolveSponsorTarget } from "@/lib/sponsor-tiers";
import { isAwaitingOnlinePayment } from "@/lib/orders/pickup-desk.server";
import { isCheckoutSessionPaid } from "@/lib/stripe-webhook.server";
import { deletePermissionsForKey } from "@/lib/s3.server";
import { redactForUnsignedCode, type VerifyResult } from "@/lib/verify.server";
import { isDestructiveMigration } from "@/lib/dev-migrations.server";
import { newCertificateId } from "@/lib/sponsorship.server";
import { sessionSecret } from "@/lib/local-auth.server";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("tweede stap: geldigheid", () => {
  const now = Math.floor(Date.now() / 1000);

  it("aanvaardt een recente tweede stap", () => {
    expect(mfaDone({ claims: { mfa: true, mfa_at: now - 60 } })).toBe(true);
  });

  it("weigert een tweede stap ouder dan 24 uur", () => {
    expect(MFA_MAX_AGE_SECONDS).toBe(24 * 3600);
    expect(mfaDone({ claims: { mfa: true, mfa_at: now - MFA_MAX_AGE_SECONDS - 60 } })).toBe(false);
  });

  it("weigert een sessie zonder tweede stap of zonder tijdstip", () => {
    expect(mfaDone({ claims: { email: "a@b.be" } })).toBe(false);
    expect(mfaDone({ claims: { mfa: true } })).toBe(false);
    expect(mfaDone({ claims: undefined })).toBe(false);
  });
});

describe("sessiesleutel", () => {
  it("valt nooit terug op de databaseverbinding", () => {
    vi.stubEnv("AUTH_JWT_SECRET", "");
    vi.stubEnv("JWT_SECRET", "");
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("DATABASE_URL", "postgres://user:pw@host/db?sslmode=require-and-long-enough");
    expect(sessionSecret()).toBeNull();
  });

  it("weigert een te korte sleutel en aanvaardt AUTH_SECRET van 32+ tekens", () => {
    vi.stubEnv("AUTH_JWT_SECRET", "");
    vi.stubEnv("JWT_SECRET", "");
    vi.stubEnv("AUTH_SECRET", "kort");
    expect(sessionSecret()).toBeNull();
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    expect(sessionSecret()).toBe("x".repeat(32));
  });
});

describe("peter/meterschap: tarief hoort bij het dier", () => {
  const alpaca = { id: 7, name: "Pino", species: "Alpaca" };

  it("weigert een alpaca tegen het tarief van een klein dier", () => {
    const target = resolveSponsorTarget({
      tierId: "klein-dier-year",
      lang: "nl",
      animalId: 7,
      animal: alpaca,
    });
    expect(target).toEqual({ ok: false, reason: "tier_mismatch" });
  });

  it("aanvaardt het juiste tarief en neemt de naam uit de dierenlijst", () => {
    const target = resolveSponsorTarget({
      tierId: "alpaca-year",
      lang: "nl",
      animalId: 7,
      animal: alpaca,
    });
    expect(target).toEqual({ ok: true, animalId: 7, animalName: "Pino" });
  });

  it("weigert een onbekend dier en gebruikt de categorienaam zonder dier", () => {
    expect(
      resolveSponsorTarget({ tierId: "alpaca-year", lang: "nl", animalId: 99, animal: null }),
    ).toEqual({ ok: false, reason: "unknown_animal" });
    expect(
      resolveSponsorTarget({ tierId: "bijenkorf-month", lang: "fr", animalId: null, animal: null }),
    ).toEqual({ ok: true, animalId: null, animalName: "Ruche" });
  });
});

describe("afhalen en betalen", () => {
  it("een online bestelling die op betaling wacht gaat niet mee", () => {
    expect(isAwaitingOnlinePayment("pending")).toBe(true);
    expect(isAwaitingOnlinePayment(null)).toBe(true);
    expect(isAwaitingOnlinePayment("pending_pickup")).toBe(false);
    expect(isAwaitingOnlinePayment("paid")).toBe(false);
  });

  it("een afgeronde checkout telt pas als betaald wanneer het geld binnen is", () => {
    expect(isCheckoutSessionPaid({ payment_status: "paid" })).toBe(true);
    expect(isCheckoutSessionPaid({ payment_status: "unpaid" })).toBe(false);
    expect(isCheckoutSessionPaid({ payment_status: "no_payment_required" })).toBe(false);
  });
});

describe("bestanden wissen", () => {
  it("facturen en app-bestanden zijn nooit wisbaar via de algemene route", () => {
    expect(deletePermissionsForKey("invoices/INV-2026-1.pdf")).toBeNull();
    expect(deletePermissionsForKey("app-assets/logo.png")).toBeNull();
    expect(deletePermissionsForKey("shop/../invoices/x.pdf")).toBeNull();
  });

  it("een module-map vraagt het recht van die module of mediabeheer", () => {
    expect(deletePermissionsForKey("shop/1-foto.webp")).toEqual(["manage_media", "manage_products"]);
    expect(deletePermissionsForKey("team/1-foto.webp")).toEqual(["manage_media", "manage_team"]);
    expect(deletePermissionsForKey("onbekend/1.webp")).toEqual(["manage_media"]);
  });
});

describe("certificaten", () => {
  it("een leesbare code zonder handtekening toont enkel een afgekorte naam en geen score", () => {
    const full: VerifyResult = {
      valid: true,
      code: "KNJ-2026-0001",
      naam: "Jan De Smet",
      score: "9/10",
      behaald_op: "2026-05-01",
      academy: "Konijn",
      slug: "konijn",
      volgnummer: 1,
      badge_icon: null,
    };
    const redacted = redactForUnsignedCode(full);
    expect(redacted).toMatchObject({ valid: true, naam: "Jan S.", score: null });
  });

  it("sponsorcertificaten krijgen een nummer met 64 willekeurige bits", () => {
    const id = newCertificateId();
    expect(id).toMatch(/^PM-[0-9A-F]{8}-[0-9A-F]{8}$/);
    expect(newCertificateId()).not.toBe(id);
  });
});

describe("migraties", () => {
  it("bestanden die gegevens wijzigen of wissen worden niet automatisch herhaald", () => {
    expect(isDestructiveMigration("delete from academy_vragen where true;")).toBe(true);
    expect(isDestructiveMigration("INSERT INTO products (title) values ('x');")).toBe(true);
    expect(isDestructiveMigration("update public.orders set lang = 'nl';")).toBe(true);
    expect(isDestructiveMigration("-- delete from x\ncreate table if not exists t (id int);")).toBe(false);
    expect(isDestructiveMigration("alter table t add column if not exists c text;")).toBe(false);
  });
});
