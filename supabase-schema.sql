create extension if not exists pgcrypto;

create table if not exists public.verified_students (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  application_no text not null,
  application_no_masked text not null,
  reddit_username text,
  reddit_username_norm text,
  candidate_name text not null,
  college text not null,
  branch text not null,
  show_branch boolean not null default true,
  round_no integer,
  rank_used integer,
  category text,
  quota text,
  generated_on text,
  pdf_fingerprint text not null,
  pdf_file_hash text not null,
  pdf_page_count integer,
  pdf_producer text,
  tamper_status text not null default 'clear',
  tamper_flags jsonb not null default '[]'::jsonb
);

alter table public.verified_students enable row level security;

create unique index if not exists verified_students_application_no_key
  on public.verified_students (application_no);

create unique index if not exists verified_students_pdf_fingerprint_key
  on public.verified_students (pdf_fingerprint);

create unique index if not exists verified_students_pdf_file_hash_key
  on public.verified_students (pdf_file_hash);

create unique index if not exists verified_students_reddit_username_norm_key
  on public.verified_students (reddit_username_norm)
  where reddit_username_norm is not null;

create index if not exists verified_students_created_at_idx
  on public.verified_students (created_at desc);

create index if not exists verified_students_college_idx
  on public.verified_students (college);

create index if not exists verified_students_rank_used_idx
  on public.verified_students (rank_used);

create or replace view public.verified_students_public as
select
  id,
  created_at,
  application_no_masked,
  reddit_username,
  college,
  case when show_branch then branch else null end as branch,
  show_branch,
  round_no,
  rank_used,
  generated_on,
  pdf_page_count,
  pdf_producer,
  tamper_status,
  tamper_flags
from public.verified_students;

drop policy if exists "Anyone can submit a verified student" on public.verified_students;

create policy "Anyone can submit a verified student"
  on public.verified_students
  for insert
  with check (
    (application_no like '0-%' or application_no ~ '^[0-9]{8,}$')
    and college <> ''
    and branch <> ''
    and candidate_name <> ''
    and pdf_fingerprint ~ '^[a-f0-9]{64}$'
    and pdf_file_hash ~ '^[a-f0-9]{64}$'
    and tamper_status in ('clear', 'review')
    and jsonb_typeof(tamper_flags) = 'array'
  );

grant usage on schema public to anon;
grant select on public.verified_students_public to anon;
grant insert on public.verified_students to anon;
