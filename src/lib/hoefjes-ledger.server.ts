/**
 * Hoefjes-logboek: elke puntenmutatie is een rij met reden en medewerker.
 * Dagbezoek-check-in kan maximaal één keer per lid per Brusselse kalenderdag
 * (unieke index), en saldo + logrij worden in één instructie geschreven.
 */
import { db } from "./neon.server";
import { CHECKIN_HOEFJES } from "./member-qr";
import type { HoefjesCorrection } from "./hoefjes-rules";

let ensured = false;
export async function ensureHoefjesSchema(): Promise<void> {
  if (ensured) return;
  const sql = db();
  await sql`alter table profiles add column if not exists hoefjes_balance integer not null default 0`;
  await sql`
    create table if not exists hoefjes_transactions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references profiles(id) on delete cascade,
      amount integer not null,
      balance_after integer,
      kind text not null check (kind in ('checkin','workshop','sponsorship','purchase','correction','redeem')),
      reason text not null default '',
      staff_user_id uuid,
      staff_email text,
      day date not null default ((now() at time zone 'Europe/Brussels')::date),
      created_at timestamptz not null default now()
    )
  `;
  await sql`create unique index if not exists hoefjes_checkin_once_per_day on hoefjes_transactions(user_id, day) where kind = 'checkin'`;
  await sql`create index if not exists hoefjes_transactions_user_idx on hoefjes_transactions(user_id, created_at desc)`;
  ensured = true;
}

export type CheckInResult =
  | { ok: true; already: boolean; name: string | null; balance: number; lastVisit: string | null; walletSync?: import("./wallet-member-sync.server").MemberSyncStatus }
  | { ok: false; reason: "unknown" };

export async function checkInMember(
  memberId: string,
  staff: { userId: string | null; email: string | null },
): Promise<CheckInResult> {
  if (!staff.userId) throw new Error("Geen geldige medewerkerssessie.");
  if (staff.userId.toLowerCase() === memberId.toLowerCase()) {
    throw new Error("Medewerkers kunnen zichzelf geen Hoefjes toekennen.");
  }
  await ensureHoefjesSchema();
  const { ensureMemberProfile } = await import("./member-profile.server");
  await ensureMemberProfile(memberId).catch(() => false);
  const sql = db();
  const prev = (await sql`
    select p.id, coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.full_name) as name,
           (select max(created_at) from hoefjes_transactions t where t.user_id = p.id and t.kind = 'checkin') as last_visit
    from profiles p where p.id = ${memberId}::uuid limit 1
  `) as { id: string; name: string | null; last_visit: string | null }[];
  const member = prev[0];
  if (!member) return { ok: false, reason: "unknown" };

  const rows = (await sql`
    with locked as materialized (
      select id, coalesce(hoefjes_balance, 0) as balance from profiles
      where id = ${memberId}::uuid for update
    ), ins as (
      insert into hoefjes_transactions (user_id, amount, balance_after, kind, reason, staff_user_id, staff_email)
      select id, ${CHECKIN_HOEFJES}, balance + ${CHECKIN_HOEFJES}, 'checkin', 'Dagbezoek gescand', ${staff.userId}::uuid, ${staff.email}
      from locked
      on conflict (user_id, day) where kind = 'checkin' do nothing
      returning id, balance_after
    ), upd as (
      update profiles set hoefjes_balance = (select balance_after from ins)
      where id = ${memberId}::uuid and exists (select 1 from ins)
      returning hoefjes_balance
    )
    select (select count(*) from ins)::int as inserted,
           coalesce((select hoefjes_balance from upd),
                    (select balance from locked)) as balance
  `) as { inserted: number; balance: number }[];
  const r = rows[0];
  if (!r) throw new Error("Hoefjes check-in failed");
  return { ok: true, already: r.inserted === 0, name: member.name, balance: Number(r.balance), lastVisit: member.last_visit };
}

export type HoefjesLogRow = {
  id: string; user_id: string; name: string | null; amount: number; balance_after: number | null;
  kind: string; reason: string; staff_email: string | null; created_at: string;
};

export async function listHoefjesHistory(memberId: string | null, offset: number) {
  await ensureHoefjesSchema();
  const rows = await db()`
    select t.id, t.user_id, coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.full_name) as name,
      t.amount, t.balance_after, t.kind, t.reason, t.staff_email, t.created_at
    from hoefjes_transactions t join profiles p on p.id = t.user_id
    where (${memberId}::uuid is null or t.user_id = ${memberId}::uuid)
    order by t.created_at desc, t.id desc limit 51 offset ${offset}
  ` as HoefjesLogRow[];
  return { rows: rows.slice(0, 50), hasMore: rows.length > 50 };
}

export async function searchHoefjesMembers(search: string) {
  await ensureHoefjesSchema();
  return await db()`
    select id, coalesce(nullif(trim(concat_ws(' ', first_name, last_name)), ''), full_name, email) as name,
      hoefjes_balance as balance
    from profiles where concat_ws(' ', first_name, last_name, full_name, email, id::text) ilike ${`%${search}%`}
    order by full_name nulls last, id limit 20
  ` as { id: string; name: string; balance: number }[];
}

export async function correctMemberHoefjes(input: HoefjesCorrection, staff: { userId: string; email: string | null }) {
  // Niemand corrigeert zijn eigen saldo: dat moet een andere beheerder doen.
  if (!staff.userId || staff.userId.toLowerCase() === input.memberId.toLowerCase()) {
    throw new Error("Je kan je eigen Hoefjes-saldo niet zelf aanpassen.");
  }
  await ensureHoefjesSchema();
  const sql = db();
  const rows = await sql`
    with locked as materialized (
      select id, coalesce(hoefjes_balance, 0) as balance from profiles where id = ${input.memberId}::uuid for update
    ), ins as (
      insert into hoefjes_transactions(id, user_id, amount, balance_after, kind, reason, staff_user_id, staff_email)
      select ${input.operationId}::uuid, id, ${input.amount}, balance + ${input.amount}, 'correction', ${input.reason}, ${staff.userId}::uuid, ${staff.email}
      from locked where balance + ${input.amount} >= 0
      on conflict(id) do nothing returning balance_after
    ), upd as (
      update profiles set hoefjes_balance = (select balance_after from ins)
      where id = ${input.memberId}::uuid and exists(select 1 from ins) returning hoefjes_balance
    ) select hoefjes_balance as balance from upd
  ` as { balance: number }[];
  const updated = rows[0];
  if (updated) return { balance: Number(updated.balance), already: false };
  // A retry must match the original operation, not merely reuse another row's ID.
  const existing = await sql`
    select balance_after as balance from hoefjes_transactions
    where id = ${input.operationId}::uuid and user_id = ${input.memberId}::uuid
      and kind = 'correction' and amount = ${input.amount} and reason = ${input.reason}
      and staff_user_id = ${staff.userId}::uuid
  ` as { balance: number }[];
  if (existing[0]) return { balance: Number(existing[0].balance), already: true };
  throw new Error("Correction rejected: unknown member, insufficient balance or conflicting operation.");
}
