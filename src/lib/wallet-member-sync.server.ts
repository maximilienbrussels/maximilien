import { db } from "./neon.server";
import { googleWalletClient, WalletApiError } from "./wallet-google-api.server";

export type MemberSyncStatus = "updated" | "not_saved" | "unavailable";

/** Never roll back an earned point or ask the user to scan again on Google failure. */
export async function syncMemberBalance(memberId: string): Promise<MemberSyncStatus> {
  try {
    const api = await googleWalletClient();
    const path = `loyaltyObject/${encodeURIComponent(`${api.issuerId}.hooi_${memberId}`)}`;
    const object = await api.request(path);
    // Read the authoritative balance, never a value supplied by a browser or old scan.
    const rows = await db()`select hoefjes_balance from profiles where id = ${memberId}::uuid` as { hoefjes_balance: number }[];
    const member = rows[0];
    if (!member) return "unavailable";
    const modules = Array.isArray(object["textModulesData"]) ? object["textModulesData"] : [];
    const balance = Number(member.hoefjes_balance);
    await api.request(path, "PATCH", {
      loyaltyPoints: { balance: { int: balance } },
      textModulesData: modules.map((m: Record<string, unknown>) =>
        m["id"] === "balance" ? { ...m, body: String(balance) } : m,
      ),
    });
    return "updated";
  } catch (error) {
    if (error instanceof WalletApiError && error.status === 404) return "not_saved";
    // No tokens, email addresses or provider response bodies in diagnostics.
    console.error("[Wallet sync] Member balance update unavailable");
    return "unavailable";
  }
}