import { describe, expect, it } from "vitest";
import { crossSiteRejection } from "@/lib/route-auth.server";

const req = (headers: Record<string, string>, method = "POST") =>
  new Request("https://maximilien.brussels/api/chat", { method, headers });

describe("cross-site guard for cookie-authenticated routes", () => {
  it("blocks a POST from another site", async () => {
    expect((await crossSiteRejection(req({ origin: "https://evil.example", "sec-fetch-site": "cross-site" })))?.status).toBe(403);
  });
  it("allows a POST from the site itself", async () => {
    expect(await crossSiteRejection(req({ origin: "https://maximilien.brussels", host: "maximilien.brussels" }))).toBeNull();
  });
  it("allows reads", async () => {
    expect(await crossSiteRejection(req({ origin: "https://evil.example" }, "GET"))).toBeNull();
  });
});
