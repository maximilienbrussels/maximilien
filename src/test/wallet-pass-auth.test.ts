import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), credentials: vi.fn(), save: vi.fn(), database: vi.fn(),
}));
vi.mock("@/lib/route-auth.server", () => ({ requireRouteAuth: mocks.auth }));
vi.mock("@/lib/google-wallet.server", () => ({
  readWalletCredentials: mocks.credentials, createMemberSaveUrl: mocks.save,
  WalletKeyError: class extends Error {},
}));
vi.mock("@/lib/public-profile.server", () => ({ ensureProfile: async () => ({ is_public: false }) }));
vi.mock("@/lib/member-profile.server", () => ({ ensureMemberProfile: async () => true }));
vi.mock("@/lib/neon.server", () => ({ db: () => mocks.database }));
import { Route } from "@/routes/api/wallet/google/pass";

const id = "3f2b8c1e-9a4d-4b7e-8c21-5d6e7f809a1b";
async function post(body: Record<string, unknown> = { memberId: id, locale: "nl" }) {
  const handlers = Route.options.server?.handlers;
  if (!handlers || typeof handlers === "function" || typeof handlers.POST !== "function") throw new Error("Missing handler");
  const response = await handlers.POST({ request: new Request("http://localhost/api/wallet/google/pass", {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: "test-session" }, body: JSON.stringify(body),
  }) } as Parameters<typeof handlers.POST>[0]);
  if (!(response instanceof Response)) throw new Error("Missing response");
  return response;
}
describe("Wallet pass ownership and cookie authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ auth: { userId: id, email: null } });
    mocks.credentials.mockReturnValue({ issuerId: "test", clientEmail: "test@example.org", privateKey: "test" });
    mocks.database.mockResolvedValue([{ name: "Server member", balance: 7 }]);
    mocks.save.mockResolvedValue("https://pay.google.com/gp/v/save/test");
  });
  it("accepts a verified cookie session and ignores a forged name or balance", async () => {
    expect((await post({ memberId: id, memberName: "Forged", hooiBalance: 999, locale: "nl" })).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith({ memberId: id, memberName: "Server member", hooiBalance: 7, locale: "nl" }, expect.anything());
  });
  it("refuses another member before reading or signing", async () => {
    expect((await post({ memberId: "4f2b8c1e-9a4d-4b7e-8c21-5d6e7f809a1b" })).status).toBe(403);
    expect(mocks.database).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("preserves an authentication or cross-site rejection", async () => {
    mocks.auth.mockResolvedValue({ response: Response.json({ error: "blocked" }, { status: 403 }) });
    expect((await post()).status).toBe(403);
    expect(mocks.credentials).not.toHaveBeenCalled();
  });
  it("returns a non-cacheable unavailable result when signing credentials are absent", async () => {
    mocks.credentials.mockReturnValue(null);
    const response = await post();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect((await response.json()).error).toBe("wallet_not_configured");
    expect(mocks.save).not.toHaveBeenCalled();
  });
});