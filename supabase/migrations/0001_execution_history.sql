-- UAAT execution-history foundation.
-- No anon/authenticated policies are intentionally created. Until user auth and
-- API authorization are implemented, only the server-side service role may access
-- these tables. Never expose SUPABASE_SECRET_KEY to browser code.

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.test_cases (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  platform text not null check (platform in ('web', 'android', 'ios')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.execution_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  test_case_id uuid references public.test_cases(id) on delete set null,
  status text not null check (status in ('queued', 'running', 'passed', 'failed', 'skipped', 'error')),
  source text not null check (source in ('web-smoke', 'playwright', 'maestro', 'appium', 'manual')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  duration_ms bigint check (duration_ms is null or duration_ms >= 0),
  summary text check (summary is null or char_length(summary) <= 2000),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint execution_run_completion_consistency check (
    (status in ('queued', 'running') and completed_at is null)
    or (status in ('passed', 'failed', 'skipped', 'error') and completed_at is not null)
  )
);

create table if not exists public.execution_run_logs (
  id bigint generated always as identity primary key,
  execution_run_id uuid not null references public.execution_runs(id) on delete cascade,
  level text not null check (level in ('debug', 'info', 'warn', 'error')),
  message text not null check (char_length(message) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists test_cases_project_created_idx
  on public.test_cases(project_id, created_at desc);
create index if not exists execution_runs_project_created_idx
  on public.execution_runs(project_id, created_at desc);
create index if not exists execution_runs_case_created_idx
  on public.execution_runs(test_case_id, created_at desc);
create index if not exists execution_run_logs_run_created_idx
  on public.execution_run_logs(execution_run_id, created_at asc);

alter table public.projects enable row level security;
alter table public.test_cases enable row level security;
alter table public.execution_runs enable row level security;
alter table public.execution_run_logs enable row level security;

revoke all on public.projects, public.test_cases, public.execution_runs, public.execution_run_logs from anon, authenticated;
grant all on public.projects, public.test_cases, public.execution_runs, public.execution_run_logs to service_role;
grant usage, select on sequence public.execution_run_logs_id_seq to service_role;
