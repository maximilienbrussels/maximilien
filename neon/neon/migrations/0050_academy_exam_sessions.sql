-- Server-side Academy exam sessions: only issued questions can be checked, the first answer per question is final.
create table if not exists public.academy_exam_sessions (
  sessie text primary key,
  academy_id uuid not null,
  doelgroep text not null,
  vraag_ids uuid[] not null,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  user_id uuid
);
create table if not exists public.academy_exam_answers (
  sessie text not null references public.academy_exam_sessions(sessie) on delete cascade,
  vraag_id uuid not null,
  gekozen_index integer,
  getal double precision,
  created_at timestamptz not null default now(),
  primary key (sessie, vraag_id)
);
create index if not exists academy_exam_sessions_created_idx on public.academy_exam_sessions (created_at);
