/**
 * Eenmalige welkomstmail, fail-closed: alleen wie de rij effectief kan claimen
 * krijgt een mail. Een databasefout betekent "niet versturen", zodat een
 * redeploy of tijdelijke storing nooit opnieuw mails naar alle leden stuurt.
 */
import { db, hasDatabase } from "./neon.server";

let ready: Promise<boolean> | null = null;

function ensureTable(): Promise<boolean> {
  ready ??= (async () => {
    try {
      const existed = (await db()`select to_regclass('public.welcome_mail_sent') as t`) as Array<{
        t: string | null;
      }>;
      await db()`create table if not exists public.welcome_mail_sent (
        email text primary key,
        sent_at timestamptz not null default now()
      )`;
      if (!existed[0]?.t) {
        // Bestaande leden hebben hun welkomstmail al eerder ontvangen.
        await db()`insert into public.welcome_mail_sent (email)
          select lower(email) from public.app_users
          where created_at < now() - interval '1 day'
          on conflict do nothing`;
      }
      return true;
    } catch (e) {
      console.error("[welcome-mail] schema", e);
      ready = null;
      return false;
    }
  })();
  return ready;
}

export async function claimWelcomeMail(email: string): Promise<boolean> {
  if (!hasDatabase() || !(await ensureTable())) return false;
  try {
    const rows = (await db()`insert into public.welcome_mail_sent (email)
      values (${email.toLowerCase()}) on conflict do nothing returning email`) as unknown[];
    return rows.length === 1;
  } catch (e) {
    console.error("[welcome-mail] claim", e);
    return false;
  }
}
