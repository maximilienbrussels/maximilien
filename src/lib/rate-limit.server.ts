/**
 * Server-side rate limiting via de `check_rate_limit` database-functie.
 * Enkel bereikbaar met de service role, dus niet manipuleerbaar vanuit de browser.
 */
export async function checkRateLimit(
  bucket: string,
  identifier: string,
  maxEvents: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const { dbAdmin } = await import("@/lib/db-admin.server");
    const client = dbAdmin as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: unknown }>;
    };
    const { data, error } = await client.rpc("check_rate_limit", {
      _bucket: bucket,
      _identifier: identifier,
      _max_events: maxEvents,
      _window_seconds: windowSeconds,
    });
    if (error) return true; // fail-open: nooit de winkel blokkeren bij een DB-hik
    return data !== false;
  } catch {
    return true;
  }
}

let strictSchema: Promise<boolean> | null = null;

function ensureStrictSchema(): Promise<boolean> {
  if (!strictSchema) {
    strictSchema = (async () => {
      try {
        const { db, hasDatabase } = await import("@/lib/neon.server");
        if (!hasDatabase()) return false;
        await db()`
          create table if not exists public.app_rate_limits (
            bucket text not null,
            identifier text not null,
            window_start timestamptz not null,
            hits integer not null default 0,
            primary key (bucket, identifier, window_start)
          )`;
        return true;
      } catch (error) {
        console.error("[rate-limit] tabel aanmaken mislukt:", error);
        strictSchema = null;
        return false;
      }
    })();
  }
  return strictSchema;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Strikte limiet voor aanmelden, codes en de tweede stap.
 *
 * Anders dan `checkRateLimit` faalt deze GESLOTEN: is de teller niet te
 * lezen of te schrijven, dan wordt de poging geweigerd. De teller staat in een
 * eigen tabel en hangt dus niet af van de `check_rate_limit`-databasefunctie.
 * Identifiers (IP, e-mailadres) worden enkel gehasht bewaard.
 */
export async function checkStrictRateLimit(
  bucket: string,
  identifier: string,
  maxEvents: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    if (!(await ensureStrictSchema())) return false;
    const { db } = await import("@/lib/neon.server");
    const id = await sha256Hex(`${bucket}:${identifier}`);
    const rows = (await db()`
      insert into public.app_rate_limits (bucket, identifier, window_start, hits)
      values (
        ${bucket}, ${id},
        to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}::int) * ${windowSeconds}::int),
        1
      )
      on conflict (bucket, identifier, window_start)
      do update set hits = public.app_rate_limits.hits + 1
      returning hits`) as { hits: number }[];
    const hits = Number(rows[0]?.hits ?? Number.POSITIVE_INFINITY);
    if (hits === 1) {
      // Bij het begin van een nieuw venster: oude vensters van deze sleutel opruimen.
      await db()`
        delete from public.app_rate_limits
         where bucket = ${bucket} and identifier = ${id}
           and window_start < now() - make_interval(secs => ${windowSeconds * 2}::int)`.catch(
        () => undefined,
      );
    }
    return hits <= maxEvents;
  } catch (error) {
    console.error("[rate-limit] strikte limiet niet te controleren:", error);
    return false;
  }
}

/** Beste inschatting van het client-IP achter de edge-proxy. */
export function clientIdentifier(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const ip =
    headers.get("cf-connecting-ip") ??
    (forwarded ? forwarded.split(",")[0]?.trim() : null) ??
    headers.get("x-real-ip") ??
    "unknown";
  return ip.slice(0, 64);
}
