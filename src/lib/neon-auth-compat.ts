/* eslint-disable @typescript-eslint/no-explicit-any */
/** Imported API shape, backed exclusively by own server RPCs and HttpOnly cookies. */
import { getOwnSession, logoutOwnSession, queryOwnAccount, registerOwnAccount, requestOwnMail, verifyOwnCode } from "./own-auth.functions";
import { loginWithPassword, redeemAuthToken, resetPasswordWithToken, changePassword, updateOwnProfile } from "./local-auth.functions";
import type { QueryBuilder } from "./db-types";

const listeners = new Set<(event: any, session: any) => void>();
function browserUser(user: any): any {
  return user ? { ...user, user_metadata: { full_name: user.name, avatar_url: user.avatarUrl }, email_confirmed_at: user.emailVerifiedAt } : null;
}
function sessionFor(user: any): any { return user ? { user: browserUser(user), access_token: "", refresh_token: "" } : null; }
function emit(event: string, user: any) { for (const fn of listeners) fn(event, sessionFor(user)); }
async function result(run: () => Promise<any>, event?: string): Promise<any> {
  try {
    const data = await run();
    if (event) emit(event, data.user);
    return { data: { ...data, user: browserUser(data.user), session: sessionFor(data.user) }, error: null };
  } catch (error) { return { data: { user: null, session: null }, error: { message: error instanceof Error ? error.message : "Aanmelden mislukt." } }; }
}
function pathOf(raw?: string) {
  if (!raw) return "/account";
  try { const u = new URL(raw, window.location.origin); return `${u.pathname}${u.search}`; } catch { return "/account"; }
}

export const neonAuthCompat = {
  getUser: () => result(() => getOwnSession()),
  getSession: () => result(() => getOwnSession()),
  signInWithPassword: (data: { email: string; password: string }) => result(() => loginWithPassword({ data }), "SIGNED_IN"),
  signInWithOtp: (input: any) => result(async () => {
    await requestOwnMail({ data: { email: input.email, kind: "magic", next: pathOf(input.options?.emailRedirectTo) } });
    return { user: null };
  }),
  resetPasswordForEmail: (email: string, options?: any) => result(async () => {
    await requestOwnMail({ data: { email, kind: "reset", next: pathOf(options?.redirectTo) } });
    return { user: null };
  }),
  signUp: (input: any) => result(() => registerOwnAccount({ data: {
    email: input.email, password: input.password,
    ...(input.options?.data?.full_name ? { name: input.options.data.full_name } : {}),
  } })).then((r) => ({ ...r, data: { ...r.data, session: null } })),
  verifyOtp: (input: any) => result(async () => {
    if (input.email && input.token && /^\d{6}$/.test(input.token)) return verifyOwnCode({ data: { email: input.email, code: input.token } });
    if (input.type === "recovery") throw new Error("Open de herstellink uit je e-mail om je wachtwoord te wijzigen.");
    return redeemAuthToken({ data: { token: input.token_hash ?? input.token, kind: input.type === "email" ? "verify" : "magic" } });
  }, "SIGNED_IN"),
  exchangeCodeForSession: (token: string) => result(() => redeemAuthToken({ data: { token } }), "SIGNED_IN"),
  resend: (input: any) => result(async () => {
    await requestOwnMail({ data: { email: input.email, kind: "verify" } }); return { user: null };
  }),
  updateUser: (input: any) => result(async () => {
    if (input.password) {
      const token = typeof window === "undefined" ? null : new URL(window.location.href).searchParams.get("token");
      if (token) return resetPasswordWithToken({ data: { token, password: input.password } });
      await changePassword({ data: { password: input.password, ...(input.current_password ? { currentPassword: input.current_password } : {}) } });
    } else if (input.data) await updateOwnProfile({ data: { name: input.data.full_name ?? input.data.name } });
    return getOwnSession();
  }, "USER_UPDATED"),
  // Tokens returned by old components are only a non-secret cookie-session marker.
  setSession: (_session: any) => result(() => getOwnSession(), "SIGNED_IN"),
  signOut: (_options?: any) => result(async () => { await logoutOwnSession(); emit("SIGNED_OUT", null); return { user: null }; }),
  onAuthStateChange: (callback: (event: any, session: any) => void) => {
    listeners.add(callback);
    return { data: { subscription: { unsubscribe: () => { listeners.delete(callback); } } } };
  },
};

function accountQuery(table: string): QueryBuilder {
  let columns = "*";
  let single = false;
  const query: any = {};
  query.select = (value = "*") => { columns = value; return query; };
  for (const name of ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is", "match", "order", "limit", "range"]) query[name] = () => query;
  for (const name of ["insert", "upsert", "update", "delete"]) query[name] = () => { throw new Error("Gebruik de gecontroleerde accountactie om gegevens te wijzigen."); };
  query.single = query.maybeSingle = () => { single = true; return query; };
  query.then = (ok: any, fail: any) => {
    if (table !== "profiles" && table !== "user_roles") return Promise.resolve({ data: single ? null : [], error: { message: "Geen toegang tot deze gegevens." } }).then(ok, fail);
    return queryOwnAccount({ data: { table, columns, single } }).then(ok, fail);
  };
  return query;
}
export const neonSupabaseCompat = {
  auth: neonAuthCompat, from: accountQuery,
  rpc: async (_fn: string, _args?: any): Promise<any> => ({ data: null, error: { message: "Gebruik een gecontroleerde serveractie." } }),
  channel: (_name: string): any => { const c: any = { on: () => c, subscribe: () => c, unsubscribe: async () => {} }; return c; },
  removeChannel: async (_channel: any) => {},
};
