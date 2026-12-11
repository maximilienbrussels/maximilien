/**
 * Eigen authenticatie bovenop Neon Postgres — server-only.
 *
 * Geen externe Neon Auth / Better Auth meer: gebruikers staan in
 * `public.app_users`, wachtwoorden worden met bcrypt gehasht en sessies zijn
 * door onszelf ondertekende JWT's (HS256). Eenmalige tokens (inloglink,
 * bevestiging, wachtwoordherstel) staan in `public.app_auth_tokens`.
 */
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { db, hasDatabase } from "./neon.server";

export type AppUser = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  emailVerifiedAt: string | null;
};

export type SessionClaims = {
  sub: string;
  email: string;
  name?: string | null;
  email_verified?: boolean;
  [key: string]: unknown;
};

const SESSION_TTL_SECONDS = 30 * 24 * 3600;

/** Minimale lengte van de sessiesleutel (tekens). */
const MIN_SECRET_LENGTH = 32;

/**
 * De eigen sessiesleutel uit de omgeving, of null wanneer er geen (geldige)
 * is ingesteld. Geaccepteerde namen, in volgorde: AUTH_JWT_SECRET, JWT_SECRET,
 * AUTH_SECRET.
 */
export function sessionSecret(): string | null {
  const raw = (
    process.env["AUTH_JWT_SECRET"] ||
    process.env["JWT_SECRET"] ||
    process.env["AUTH_SECRET"] ||
    ""
  ).trim();
  return raw.length >= MIN_SECRET_LENGTH ? raw : null;
}

/**
 * Sleutel voor het ondertekenen van sessietokens. Er is bewust géén terugval
 * op de databaseverbinding: wie die URL kent mag daarmee geen sessies kunnen
 * vervalsen. Ontbreekt de sleutel, dan faalt aanmelden hard.
 */
function jwtSecret(): Uint8Array {
  const raw = sessionSecret();
  if (!raw) {
    throw new Error(
      `AUTH_JWT_SECRET ontbreekt of is korter dan ${MIN_SECRET_LENGTH} tekens: sessies kunnen niet veilig ondertekend worden.`,
    );
  }
  return new TextEncoder().encode(raw);
}

let schemaReady: Promise<boolean> | null = null;

/** Maakt de auth-tabellen aan wanneer ze nog niet bestaan. */
export function ensureAuthSchema(): Promise<boolean> {
  if (!hasDatabase()) return Promise.resolve(false);
  if (!schemaReady) {
    schemaReady = (async () => {
      try {
        await db()`
          create table if not exists public.app_users (
            id uuid primary key default gen_random_uuid(),
            email text not null,
            password_hash text,
            name text,
            avatar_url text,
            email_verified_at timestamptz,
            last_login_at timestamptz,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now()
          )`;
        await db()`
          create unique index if not exists app_users_email_key on public.app_users (lower(email))`;
        await db()`
          create table if not exists public.app_auth_tokens (
            token text primary key,
            kind text not null,
            email text not null,
            user_id uuid references public.app_users (id) on delete cascade,
            redirect_to text,
            expires_at timestamptz not null,
            used_at timestamptz,
            created_at timestamptz not null default now()
          )`;
        // Sessies intrekken: een teller per account (alle sessies) en een
        // lijst van afgemelde tokens (één sessie).
        await db()`
          alter table public.app_users
            add column if not exists session_version integer not null default 0`;
        await db()`
          create table if not exists public.app_revoked_sessions (
            jti text primary key,
            expires_at timestamptz not null
          )`;
        return true;
      } catch (error) {
        console.error("[auth] tabellen aanmaken mislukt:", error);
        schemaReady = null;
        return false;
      }
    })();
  }
  return schemaReady;
}

type UserRow = {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  email_verified_at: string | Date | null;
  password_hash?: string | null;
};

function toUser(row: UserRow): AppUser {
  return {
    id: String(row.id),
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    emailVerifiedAt: row.email_verified_at ? new Date(row.email_verified_at).toISOString() : null,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Zoekt een gebruiker op e-mailadres (inclusief hash, server-only). */
async function rowByEmail(email: string): Promise<UserRow | null> {
  if (!(await ensureAuthSchema())) return null;
  const rows = (await db()`
    select id, email, name, avatar_url, email_verified_at, password_hash
      from public.app_users
     where lower(email) = ${normalizeEmail(email)}
     limit 1`) as UserRow[];
  return rows[0] ?? null;
}

export async function findUserByEmail(email: string): Promise<AppUser | null> {
  const row = await rowByEmail(email);
  return row ? toUser(row) : null;
}

export async function findUserById(id: string): Promise<AppUser | null> {
  if (!(await ensureAuthSchema())) return null;
  const rows = (await db()`
    select id, email, name, avatar_url, email_verified_at
      from public.app_users where id = ${id} limit 1`) as UserRow[];
  return rows[0] ? toUser(rows[0]) : null;
}

/** Maakt (of vindt) een gebruiker. `created` vertelt of het account nieuw is. */
export async function createUser(input: {
  email: string;
  password?: string;
  name?: string;
  emailVerified?: boolean;
}): Promise<{ user: AppUser; created: boolean }> {
  if (!(await ensureAuthSchema())) {
    throw new Error("De gebruikersdatabank is tijdelijk niet bereikbaar.");
  }
  const email = normalizeEmail(input.email);
  const existing = await rowByEmail(email);
  if (existing) {
    // Bestaand account zonder wachtwoord: alleen een wachtwoord instellen
    // wanneer de aanroeper het e-mailadres al bewezen heeft (code/link).
    // Anders kan iedereen via registratie een vooraf aangemaakt account
    // (bv. een vaste eigenaar) overnemen; die gebruikt "wachtwoord vergeten".
    if (input.password && !existing.password_hash && input.emailVerified) {
      const hash = await hashPassword(input.password);
      await db()`update public.app_users
                    set password_hash = ${hash}, name = coalesce(${input.name ?? null}, name),
                        updated_at = now()
                  where id = ${existing.id}`;
    }
    return { user: toUser(existing), created: false };
  }
  const hash = input.password ? await hashPassword(input.password) : null;
  const rows = (await db()`
    insert into public.app_users (email, password_hash, name, email_verified_at)
    values (${email}, ${hash}, ${input.name ?? null}, ${input.emailVerified ? new Date().toISOString() : null})
    returning id, email, name, avatar_url, email_verified_at`) as UserRow[];
  return { user: toUser(rows[0]!), created: true };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

/**
 * Is de auth-laag bruikbaar? Zonder databankverbinding bestaan er géén
 * accounts: dan is "wachtwoord fout" een misleidende boodschap en moeten we
 * een storing melden.
 */
export async function authBackendReady(): Promise<boolean> {
  if (!hasDatabase()) return false;
  return ensureAuthSchema();
}

/** Controleert e-mail + wachtwoord. Geeft null bij een foute combinatie. */
export async function verifyPassword(
  email: string,
  password: string,
): Promise<{ user: AppUser } | null> {
  const row = await rowByEmail(email);
  if (!row?.password_hash) return null;
  const ok = await bcrypt.compare(password, row.password_hash);
  if (!ok) return null;
  await db()`update public.app_users set last_login_at = now() where id = ${row.id}`;
  return { user: toUser(row) };
}

/**
 * Zet een nieuw wachtwoord voor een gebruiker. Alle bestaande sessies van het
 * account vervallen: wie een oude token had, moet opnieuw aanmelden.
 */
export async function setPassword(userId: string, password: string): Promise<void> {
  const hash = await hashPassword(password);
  await db()`update public.app_users
                set password_hash = ${hash},
                    session_version = session_version + 1,
                    updated_at = now()
              where id = ${userId}`;
  forgetSessionState(userId);
}

/** Heeft dit account een wachtwoord? (false voor accounts met enkel link/OAuth.) */
export async function hasPassword(userId: string): Promise<boolean> {
  if (!(await ensureAuthSchema())) return false;
  const rows = (await db()`
    select (password_hash is not null) as has from public.app_users where id = ${userId} limit 1`) as {
    has: boolean;
  }[];
  return rows[0]?.has === true;
}

/** Controleert het wachtwoord van een account op id. */
export async function verifyPasswordById(userId: string, password: string): Promise<boolean> {
  if (!(await ensureAuthSchema())) return false;
  const rows = (await db()`
    select password_hash from public.app_users where id = ${userId} limit 1`) as {
    password_hash: string | null;
  }[];
  const hash = rows[0]?.password_hash;
  if (!hash) return false;
  return bcrypt.compare(password, hash);
}

/** Maakt alle sessies van een account ongeldig (bv. na een beveiligingswijziging). */
export async function revokeAllSessions(userId: string): Promise<void> {
  if (!(await ensureAuthSchema())) return;
  await db()`update public.app_users
                set session_version = session_version + 1, updated_at = now()
              where id = ${userId}`;
  forgetSessionState(userId);
}

/**
 * Het e-mailadres is zojuist bewezen (link, code of externe aanmelding).
 *
 * Was het account nog niet bevestigd, dan kan het wachtwoord door iemand
 * anders gekozen zijn (voorregistratie op andermans adres). Behalve bij de
 * bevestigingslink van de registratie zelf (`keepPassword`) vervallen dan het
 * wachtwoord, alle sessies en eventuele tweede factoren van vóór het bewijs.
 */
export async function confirmMailbox(
  userId: string,
  options: { keepPassword: boolean },
): Promise<void> {
  if (!(await ensureAuthSchema())) return;
  if (options.keepPassword) {
    await markEmailVerified(userId);
    return;
  }
  const adopted = (await db()`
    update public.app_users
       set email_verified_at = now(),
           password_hash = null,
           session_version = session_version + 1,
           updated_at = now()
     where id = ${userId} and email_verified_at is null
    returning id`) as { id: string }[];
  if (!adopted[0]) return;
  forgetSessionState(userId);
  // Tweede factoren van vóór het bewijs zijn niet te vertrouwen.
  try {
    await db()`delete from public.app_mfa where user_id = ${userId}::uuid`;
  } catch {
    /* tabel bestaat nog niet: er zijn dan ook geen factoren */
  }
  try {
    await db()`delete from public.webauthn_credentials where user_id = ${userId}::uuid`;
  } catch {
    /* tabel bestaat nog niet */
  }
  console.warn("[auth] onbevestigd account overgenomen na mailboxbewijs: oud wachtwoord gewist");
}

export async function updateProfile(
  userId: string,
  patch: { name?: string | null; avatarUrl?: string | null },
): Promise<void> {
  if (!(await ensureAuthSchema())) return;
  await db()`update public.app_users
                set name = coalesce(${patch.name ?? null}, name),
                    avatar_url = coalesce(${patch.avatarUrl ?? null}, avatar_url),
                    updated_at = now()
              where id = ${userId}`;
}

export async function markEmailVerified(userId: string): Promise<void> {
  await db()`update public.app_users
                set email_verified_at = coalesce(email_verified_at, now()), updated_at = now()
              where id = ${userId}`;
}

/* ------------------------------- sessies -------------------------------- */

/** Huidige sessieteller van een account (0 wanneer onbekend). */
async function currentSessionVersion(userId: string): Promise<number> {
  if (!(await ensureAuthSchema())) return 0;
  const rows = (await db()`
    select session_version from public.app_users where id = ${userId} limit 1`) as {
    session_version: number | null;
  }[];
  return Number(rows[0]?.session_version ?? 0);
}

/**
 * Ondertekent een sessie-JWT (HS256). `mfaAt` behoudt het tijdstip van een
 * eerdere tweede stap wanneer een sessie enkel vernieuwd wordt.
 */
export async function signSession(
  user: AppUser,
  extra?: { mfa?: boolean; mfaAt?: number },
): Promise<string> {
  const sv = await currentSessionVersion(user.id);
  return new SignJWT({
    email: user.email,
    name: user.name,
    email_verified: Boolean(user.emailVerifiedAt),
    sv,
    ...(extra?.mfa
      ? { mfa: true, mfa_at: extra.mfaAt ?? Math.floor(Date.now() / 1000) }
      : {}),
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.id)
    .setJti(randomToken(24))
    .setIssuedAt()
    .setIssuer("maximilien")
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(jwtSecret());
}

/**
 * Valideert handtekening, uitgever en vervaldatum van een sessie-JWT. Gooit
 * bij een ongeldige of verlopen token. Controleert NIET of de sessie
 * ingetrokken is: gebruik daarvoor `sessionState`.
 */
export async function verifySession(token: string): Promise<SessionClaims> {
  const { payload } = await jwtVerify(token, jwtSecret(), {
    issuer: "maximilien",
    algorithms: ["HS256"],
  });
  if (!payload.sub) throw new Error("token zonder subject");
  return payload as SessionClaims;
}

export type SessionState = "active" | "revoked" | "unknown";

/** Korte cache van geldige sessies per serverinstantie (enkel positieve uitkomsten). */
const SESSION_CACHE_MS = 15_000;
const activeSessions = new Map<string, { userId: string; until: number }>();

function forgetSessionState(userId: string) {
  for (const [key, entry] of activeSessions) {
    if (entry.userId === userId) activeSessions.delete(key);
  }
}

/**
 * Is deze (al op handtekening gecontroleerde) sessie nog geldig? Ingetrokken
 * wanneer het account niet meer bestaat, de sessieteller verhoogd werd
 * (wachtwoord/e-mail/factor gewijzigd) of deze token afgemeld is.
 * `unknown` betekent dat de databank niet bereikbaar was.
 */
export async function sessionState(claims: SessionClaims): Promise<SessionState> {
  const userId = String(claims.sub);
  const jti = typeof claims["jti"] === "string" ? (claims["jti"] as string) : "";
  const sv = Number(claims["sv"] ?? 0);
  const key = `${userId}|${sv}|${jti}`;
  const cached = activeSessions.get(key);
  if (cached && cached.until > Date.now()) return "active";
  try {
    if (!(await ensureAuthSchema())) return "unknown";
    const rows = (await db()`
      select u.session_version,
             exists (select 1 from public.app_revoked_sessions r where r.jti = ${jti}) as revoked
        from public.app_users u
       where u.id = ${userId}
       limit 1`) as { session_version: number | null; revoked: boolean }[];
    const row = rows[0];
    if (!row) return "revoked";
    if (Number(row.session_version ?? 0) !== sv || row.revoked === true) return "revoked";
    if (activeSessions.size > 5000) activeSessions.clear();
    activeSessions.set(key, { userId, until: Date.now() + SESSION_CACHE_MS });
    return "active";
  } catch (error) {
    console.error("[auth] sessiestatus opvragen mislukt:", error);
    return "unknown";
  }
}

/** Meldt precies deze sessie af (andere toestellen blijven aangemeld). */
export async function revokeSessionToken(token: string): Promise<void> {
  let claims: SessionClaims;
  try {
    claims = await verifySession(token);
  } catch {
    return; // ongeldig of verlopen: niets in te trekken
  }
  const jti = typeof claims["jti"] === "string" ? (claims["jti"] as string) : "";
  if (!jti) {
    // Oude token zonder eigen id: enkel via de accountteller in te trekken.
    await revokeAllSessions(String(claims.sub));
    return;
  }
  if (!(await ensureAuthSchema())) return;
  const exp = new Date(Number(claims["exp"] ?? 0) * 1000).toISOString();
  await db()`
    insert into public.app_revoked_sessions (jti, expires_at)
    values (${jti}, ${exp})
    on conflict (jti) do nothing`;
  // Opruimen van verlopen rijen hoort bij dezelfde schrijfactie.
  await db()`delete from public.app_revoked_sessions where expires_at < now()`;
  forgetSessionState(String(claims.sub));
}

/* -------------------------- eenmalige tokens ---------------------------- */

export type AuthTokenKind = "magic" | "verify" | "reset" | "code";

const ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function randomToken(length = 40): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Maakt een eenmalige token aan en bewaart hem in de databank. */
export async function mintToken(input: {
  kind: AuthTokenKind;
  email: string;
  ttlSeconds: number;
  redirectTo?: string;
  value?: string;
  userId?: string | null;
}): Promise<string | null> {
  if (!(await ensureAuthSchema())) return null;
  const email = normalizeEmail(input.email);
  const token = input.value ?? randomToken();
  const expires = new Date(Date.now() + input.ttlSeconds * 1000).toISOString();
  try {
    if (input.kind === "code") {
      // Verlopen codes opruimen; nog geldige codes blijven werken, zodat een
      // tweede aanvraag de code uit de eerste mail niet ongeldig maakt.
      await db()`delete from public.app_auth_tokens
                  where lower(email) = ${email} and kind = 'code' and expires_at < now()`;
    }
    await db()`
      insert into public.app_auth_tokens (token, kind, email, user_id, redirect_to, expires_at)
      values (${token}, ${input.kind}, ${email}, ${input.userId ?? null}, ${input.redirectTo ?? null}, ${expires})
      on conflict (token) do update set expires_at = excluded.expires_at, used_at = null`;
    return token;
  } catch (error) {
    console.error("[auth] token bewaren mislukt:", error);
    return null;
  }
}

type TokenRow = {
  token: string;
  kind: string;
  email: string;
  user_id: string | null;
  redirect_to: string | null;
  expires_at: string | Date;
  used_at: string | Date | null;
};

/** Haalt een geldige token op en markeert hem als gebruikt. */
export async function consumeToken(
  token: string,
  kind: AuthTokenKind,
): Promise<{ email: string; redirectTo: string | null; userId: string | null } | null> {
  if (!(await ensureAuthSchema())) {
    console.error(`[auth-token] kind=${kind} reden=db-onbereikbaar (500)`);
    return null;
  }
  // Atomisch verbruiken: van twee gelijktijdige aanvragen krijgt er maar één de rij.
  const rows = (await db()`
    delete from public.app_auth_tokens
     where token = ${token} and kind = ${kind}
    returning token, kind, email, user_id, redirect_to, expires_at, used_at`) as TokenRow[];
  const row = rows[0];
  if (!row) {
    console.warn(`[auth-token] kind=${kind} reden=niet-gevonden (404)`);
    return null;
  }
  const expired = new Date(row.expires_at).getTime() < Date.now();
  if (expired || row.used_at) {
    console.warn(
      `[auth-token] kind=${kind} reden=${row.used_at ? "al-gebruikt" : "verlopen"} (401)`,
    );
    return null;
  }
  console.info(`[auth-token] kind=${kind} status=geldig`);
  return { email: row.email, redirectTo: row.redirect_to, userId: row.user_id };

}

/** 6-cijferige inlogcode aanmaken. */
export async function mintLoginCode(email: string, ttlSeconds = 900): Promise<string | null> {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  const code = String(100000 + (bytes[0]! % 900000));
  const stored = await mintToken({ kind: "code", email, ttlSeconds, value: `${normalizeEmail(email)}:${code}` });
  return stored ? code : null;
}

/** Maakt alle openstaande inlogcodes voor een adres ongeldig (na te veel foute pogingen). */
export async function invalidateLoginCodes(email: string): Promise<void> {
  if (!(await ensureAuthSchema())) return;
  await db()`delete from public.app_auth_tokens
              where lower(email) = ${normalizeEmail(email)} and kind = 'code'`;
}

/** Controleert (en verbruikt) een inlogcode. */
export async function consumeLoginCode(email: string, code: string): Promise<boolean> {
  const consumed = await consumeToken(`${normalizeEmail(email)}:${code.trim()}`, "code");
  return Boolean(consumed);
}

/**
 * Zet een geldige inloglink/bevestigingslink om in een sessie: de gebruiker
 * wordt aangemaakt wanneer hij nog niet bestaat en het e-mailadres geldt
 * meteen als bevestigd.
 */
export async function sessionFromMagicToken(
  token: string,
  kind: AuthTokenKind = "magic",
): Promise<{ token: string; user: AppUser; redirectTo: string | null } | null> {
  const consumed = await consumeToken(token, kind);
  if (!consumed) return null;
  const { user } = await createUser({ email: consumed.email, emailVerified: true });
  // Enkel de bevestigingslink van de registratie zelf behoudt het wachtwoord.
  await confirmMailbox(user.id, { keepPassword: kind === "verify" });
  const fresh = (await findUserById(user.id)) ?? user;
  return {
    token: await signSession(fresh),
    user: fresh,
    redirectTo: consumed.redirectTo,
  };
}
