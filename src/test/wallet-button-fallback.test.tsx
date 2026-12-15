import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("@/lib/neon-auth-compat", () => ({ neonSupabaseCompat: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock("@/lib/use-nearby-farm", () => ({ useNearbyFarm: () => ({ supported: false, isNear: false }) }));
import { GoogleWalletButton } from "@/components/wallet/GoogleWalletButton";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("Wallet fallback states", () => {
  it("shows the card rather than a retry error when Wallet is not configured", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "wallet_not_configured" }, { status: 503 })));
    render(<GoogleWalletButton memberId="test-member" memberName="Test member" hooiBalance={4} />);
    expect(await screen.findByText("Google Wallet is hier nog niet beschikbaar — toon je QR-code aan de kassa.")).toBeInTheDocument();
    expect(screen.getByText("Test member")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Opnieuw proberen/ })).not.toBeInTheDocument();
  });
  it("does not disguise expired authentication as missing provider credentials", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "unauthorized" }, { status: 401 })));
    render(<GoogleWalletButton memberId="test-member" memberName="Test member" hooiBalance={4} />);
    expect(await screen.findByText("Je sessie is verlopen. Meld je opnieuw aan om Google Wallet te gebruiken.")).toBeInTheDocument();
  });
  it("keeps the member card visible and offers retry on temporary provider failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "signing_failed" }, { status: 500 })));
    render(<GoogleWalletButton memberId="test-member" memberName="Test member" hooiBalance={4} />);
    expect(await screen.findByRole("button", { name: "Opnieuw proberen" })).toBeInTheDocument();
    expect(screen.getByText("Test member")).toBeInTheDocument();
  });
  it("offers the pass through the official localized Google badge", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ saveUrl: "https://pay.google.com/gp/v/save/abc" })));
    render(<GoogleWalletButton memberId="test-member" memberName="Test member" hooiBalance={4} locale="fr" />);
    const link = await screen.findByRole("link", { name: "Ajouter à Google Wallet" });
    expect(link).toHaveAttribute("href", "https://pay.google.com/gp/v/save/abc");
    expect(link.querySelector("img")?.getAttribute("src")).toContain("add-to-google-wallet-fr");
  });
});
