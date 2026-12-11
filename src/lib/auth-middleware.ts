import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { DataClient } from "@/lib/db-types";

/**
 * Imported server functions keep their original middleware and data-client
 * shape, while identity and row-level access are enforced by Lovable Cloud.
 */
export const requireAuth = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    return next({
      context: {
        supabase: context.supabase as unknown as DataClient,
        userId: context.userId,
        claims: context.claims,
      },
    });
  });
