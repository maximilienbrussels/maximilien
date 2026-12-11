import { dbAdmin } from "./db-admin.server";
import type { DataClient, QueryBuilder } from "./db-types";

/** No unrestricted SQL client is ever handed to a browser or normal account. */
export function scopedDataClient(userId: string, claims: unknown): DataClient {
  return {
    from(table: string): QueryBuilder {
      const query = dbAdmin.from(table);
      if (table === "profiles") {
        return protect(query.eq("id", userId), new Set(["select", "update"]),
          new Set(["first_name", "last_name", "phone", "street", "postal_code", "city", "notify_orders", "notify_academy", "notify_newsletter"]));
      }
      if (table === "user_roles") return protect(query.eq("user_id", userId), new Set(["select"]));
      if (["academy_progress", "academy_results", "certificaten"].includes(table)) {
        return protect(query.eq("user_id", userId), new Set(["select"]));
      }
      // Other modules have their own explicit permission checks and server-only clients.
      throw new Error("Deze gegevens vereisen een afzonderlijke toegangscontrole.");
    },
    rpc: async () => ({ data: null, error: { message: "Deze actie vereist een afzonderlijke toegangscontrole." } }),
  };
}

function protect(query: QueryBuilder, allowed: Set<string>, fields?: Set<string>): QueryBuilder {
  let proxy: QueryBuilder;
  proxy = new Proxy(query, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (typeof value !== "function") return value;
      if (["insert", "upsert", "update", "delete", "select"].includes(String(key)) && !allowed.has(String(key))) {
        return () => { throw new Error("Geen toegang tot deze wijziging."); };
      }
      if (key === "then") return value.bind(target);
      return (...args: unknown[]) => {
        if (key === "update" && fields) {
          const patch = args[0] as Record<string, unknown>;
          if (!patch || Object.keys(patch).some((name) => !fields.has(name))) throw new Error("Geen toegang tot deze profielvelden.");
        }
        const result = value.apply(target, args);
        return result === target ? proxy : result;
      };
    },
  });
  return proxy;
}