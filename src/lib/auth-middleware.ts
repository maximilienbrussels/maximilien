import { createMiddleware } from "@tanstack/react-start";
import type { DataClient } from "./db-types";

/** Every call verifies persisted identity; there is no Cloud/local identity split. */
export const requireAuth = createMiddleware({ type: "function" })
  .server(async ({ next }) => {
    const { requireOwnSession } = await import("./own-session.server");
    const { claims, user } = await requireOwnSession();
    const { scopedDataClient } = await import("./own-data.server");
    return next({ context: {
      userId: user.id, claims,
      supabase: scopedDataClient(user.id, claims) as DataClient,
    } });
  });
