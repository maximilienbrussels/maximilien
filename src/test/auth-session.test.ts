import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getUser: vi.fn(),
  signOut: vi.fn(),
  getSession: vi.fn(),
}));
const from = vi.hoisted(() => vi.fn());
const channel = vi.hoisted(() => vi.fn());
const removeChannel = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth,
    from,
    rpc: vi.fn(),
    channel,
    removeChannel,
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
});

describe("Cloud session compatibility", () => {
  it("uses Cloud auth and removes the obsolete custom session key", async () => {
    localStorage.setItem("maximilien.session", "legacy-token");
    auth.getUser.mockResolvedValue({ data: { user: null }, error: null });

    const { neonAuthCompat } = await import("@/lib/neon-auth-compat");
    await neonAuthCompat.getUser();

    expect(auth.getUser).toHaveBeenCalledOnce();
    expect(localStorage.getItem("maximilien.session")).toBeNull();
  });

  it("uses the same Cloud client for data and authentication", async () => {
    const { neonSupabaseCompat } = await import("@/lib/neon-auth-compat");
    neonSupabaseCompat.from("profiles");

    expect(neonSupabaseCompat.auth).toBe(auth);
    expect(from).toHaveBeenCalledWith("profiles");
  });
});
