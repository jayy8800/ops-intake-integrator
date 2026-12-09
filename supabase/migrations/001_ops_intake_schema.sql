-- Milestone 2: Ops Intake Integrator Cloud Filing Cabinet + Row-Level Security Drawer Locks
-- Run this SQL once in Supabase Dashboard -> SQL Editor -> New Query -> Run

create extension if not exists pgcrypto;

-- 1. Workspaces (one per client company / signed-in owner)
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  name text not null,
  created_at timestamptz not null default now()
);

-- 2. Intake Runs (every email/form/PDF checked by our deterministic verification gate)
create table if not exists public.intake_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null,
  idempotency_key text not null,
  source_channel text not null check (source_channel in ('email', 'web_form', 'pdf_text')),
  subject text not null default '',
  sender_hint text not null default '',
  raw_text text not null,
  extracted_json jsonb not null,
  status text not null check (status in ('READY_TO_SYNC', 'NEEDS_HUMAN_CHECK', 'BLOCKED')),
  sync_state text not null default 'PENDING' check (sync_state in ('PENDING', 'SYNCED', 'FAILED')),
  draft_reply_subject text not null default '',
  draft_reply_body text not null default '',
  created_at timestamptz not null default now(),
  constraint intake_runs_workspace_idempotency_unique unique (workspace_id, idempotency_key)
);

-- 3. Verification Flags (every exact warning or block caught on a run)
create table if not exists public.verification_flags (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.intake_runs(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null,
  code text not null,
  severity text not null check (severity in ('block', 'warn')),
  field text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- Indexes for foreign keys and fast newest-first dashboard queries
create index if not exists idx_workspaces_owner on public.workspaces (owner_user_id);
create index if not exists idx_intake_runs_workspace_created on public.intake_runs (workspace_id, created_at desc);
create index if not exists idx_intake_runs_owner on public.intake_runs (owner_user_id);
create index if not exists idx_verification_flags_run on public.verification_flags (run_id);
create index if not exists idx_verification_flags_workspace on public.verification_flags (workspace_id);

-- Explicit Data API role grants (authenticated only; anonymous blocked)
revoke all on table public.workspaces from anon;
revoke all on table public.intake_runs from anon;
revoke all on table public.verification_flags from anon;

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.workspaces to authenticated;
grant select, insert, update, delete on table public.intake_runs to authenticated;
grant select, insert, update, delete on table public.verification_flags to authenticated;

-- Enable Row-Level Security (Drawer Locks) on every table
alter table public.workspaces enable row level security;
alter table public.intake_runs enable row level security;
alter table public.verification_flags enable row level security;

-- Workspaces policies (strict per-user isolation)
drop policy if exists "workspaces_select_own" on public.workspaces;
create policy "workspaces_select_own" on public.workspaces
  for select to authenticated
  using ((select auth.uid()) = owner_user_id);

drop policy if exists "workspaces_insert_own" on public.workspaces;
create policy "workspaces_insert_own" on public.workspaces
  for insert to authenticated
  with check ((select auth.uid()) = owner_user_id);

drop policy if exists "workspaces_update_own" on public.workspaces;
create policy "workspaces_update_own" on public.workspaces
  for update to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

drop policy if exists "workspaces_delete_own" on public.workspaces;
create policy "workspaces_delete_own" on public.workspaces
  for delete to authenticated
  using ((select auth.uid()) = owner_user_id);

-- Intake Runs policies (strict per-user isolation + workspace ownership)
drop policy if exists "intake_runs_select_own" on public.intake_runs;
create policy "intake_runs_select_own" on public.intake_runs
  for select to authenticated
  using ((select auth.uid()) = owner_user_id);

drop policy if exists "intake_runs_insert_own" on public.intake_runs;
create policy "intake_runs_insert_own" on public.intake_runs
  for insert to authenticated
  with check (
    (select auth.uid()) = owner_user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.owner_user_id = (select auth.uid())
    )
  );

drop policy if exists "intake_runs_update_own" on public.intake_runs;
create policy "intake_runs_update_own" on public.intake_runs
  for update to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

drop policy if exists "intake_runs_delete_own" on public.intake_runs;
create policy "intake_runs_delete_own" on public.intake_runs
  for delete to authenticated
  using ((select auth.uid()) = owner_user_id);

-- Verification Flags policies (strict per-user isolation)
drop policy if exists "verification_flags_select_own" on public.verification_flags;
create policy "verification_flags_select_own" on public.verification_flags
  for select to authenticated
  using ((select auth.uid()) = owner_user_id);

drop policy if exists "verification_flags_insert_own" on public.verification_flags;
create policy "verification_flags_insert_own" on public.verification_flags
  for insert to authenticated
  with check (
    (select auth.uid()) = owner_user_id
    and exists (
      select 1 from public.intake_runs r
      where r.id = run_id and r.owner_user_id = (select auth.uid())
    )
  );

drop policy if exists "verification_flags_update_own" on public.verification_flags;
create policy "verification_flags_update_own" on public.verification_flags
  for update to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

drop policy if exists "verification_flags_delete_own" on public.verification_flags;
create policy "verification_flags_delete_own" on public.verification_flags
  for delete to authenticated
  using ((select auth.uid()) = owner_user_id);
