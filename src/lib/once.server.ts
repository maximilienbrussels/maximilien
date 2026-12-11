/**
 * Eenmalig uitvoeren van een neveneffect (mail, drukopdracht) per sleutel.
 *
 * Fail-closed zoals de welkomstmail: alleen wie de rij effectief kan claimen
 * voert het effect uit. Een herhaalde of dubbele aflevering (bv. een Stripe-
 * melding die twee keer binnenkomt) doet dus niets meer. Mislukt het effect
 * zelf, dan geeft `releaseOnce` de sleutel terug zodat een nieuwe poging kan.
 */
import { db, hasDatabase } from "./neon.server";

let ready: Promise<boolean> | null = null;

function ensureTable(): Promise<boolean> {
  ready ??= (async () => {
    try {
      await db()`create table if not exists public.app_once_claims (
        key text primary key,
        claimed_at timestamptz not null default now()
      )`;
      return true;
    } catch (error) {
      console.error("[once] tabel aanmaken mislukt:", error);
      ready = null;
      return false;
    }
  })();
  return ready;
}

/** True wanneer deze aanroep de eerste is voor de sleutel. */
export async function claimOnce(key: string): Promise<boolean> {
  if (!hasDatabase() || !(await ensureTable())) return false;
  try {
    const rows = (await db()`
      insert into public.app_once_claims (key) values (${key})
      on conflict do nothing returning key`) as unknown[];
    return rows.length === 1;
  } catch (error) {
    console.error("[once] claimen mislukt:", error);
    return false;
  }
}

/** Geeft een sleutel terug nadat het effect mislukte, zodat het opnieuw kan. */
export async function releaseOnce(key: string): Promise<void> {
  try {
    await db()`delete from public.app_once_claims where key = ${key}`;
  } catch (error) {
    console.error("[once] vrijgeven mislukt:", error);
  }
}
