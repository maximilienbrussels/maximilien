/**
 * Elk login-account (app_users) moet een ledenprofiel (profiles) hebben:
 * Hoefjes, Wallet-pas en scanner lezen uit profiles. Een databanktrigger houdt
 * ze synchroon; deze helper herstelt ontbrekende rijen ook on-the-fly.
 */
import { db } from "./neon.server";

let triggerEnsured = false;

export async function ensureProfileSyncTrigger(): Promise<void> {
  if (triggerEnsured) return;
  const sql = db();
  await sql.query(`
    create or replace function public.sync_app_user_to_profile() returns trigger
    language plpgsql as $fn$
    begin
      insert into public.profiles (id, email, full_name, first_name, last_name, avatar_url, active, updated_at)
      values (new.id, new.email, new.name,
              nullif(split_part(coalesce(new.name, ''), ' ', 1), ''),
              nullif(trim(substr(coalesce(new.name, ''), length(split_part(coalesce(new.name, ''), ' ', 1)) + 1)), ''),
              new.avatar_url, true, now())
      on conflict (id) do update set
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        first_name = coalesce(public.profiles.first_name, excluded.first_name),
        last_name = coalesce(public.profiles.last_name, excluded.last_name),
        avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url),
        updated_at = now();
      return new;
    end $fn$`);
  await sql.query(`drop trigger if exists app_users_sync_profile on public.app_users`);
  await sql.query(`create trigger app_users_sync_profile after insert or update of email, name, avatar_url
                   on public.app_users for each row execute function public.sync_app_user_to_profile()`);
  triggerEnsured = true;
}

/** Garandeert een profielrij voor een bestaand account. Geeft false als het account niet bestaat. */
export async function ensureMemberProfile(userId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return false;
  const sql = db();
  const rows = (await sql`
    insert into public.profiles (id, email, full_name, first_name, last_name, avatar_url, active, updated_at)
    select u.id, u.email, u.name,
           nullif(split_part(coalesce(u.name, ''), ' ', 1), ''),
           nullif(trim(substr(coalesce(u.name, ''), length(split_part(coalesce(u.name, ''), ' ', 1)) + 1)), ''),
           u.avatar_url, true, now()
      from public.app_users u where u.id = ${userId}::uuid
    on conflict (id) do nothing
    returning id`) as { id: string }[];
  if (rows.length) return true;
  const exists = (await sql`select 1 as ok from public.profiles where id = ${userId}::uuid limit 1`) as unknown[];
  return exists.length > 0;
}

/** Eenmalige backfill van alle accounts zonder profiel. */
export async function backfillMemberProfiles(): Promise<number> {
  const rows = (await db()`
    insert into public.profiles (id, email, full_name, first_name, last_name, avatar_url, active, updated_at)
    select u.id, u.email, u.name,
           nullif(split_part(coalesce(u.name, ''), ' ', 1), ''),
           nullif(trim(substr(coalesce(u.name, ''), length(split_part(coalesce(u.name, ''), ' ', 1)) + 1)), ''),
           u.avatar_url, true, now()
      from public.app_users u
     where not exists (select 1 from public.profiles p where p.id = u.id)
    on conflict (id) do nothing
    returning id`) as { id: string }[];
  return rows.length;
}
