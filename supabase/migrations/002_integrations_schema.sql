-- Milestone 3: Inbound Webhooks (Hashed Keys) + Per-Target Sync Tracking (Google Sheets + Gmail Drafts)
-- Run this SQL once in Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. Extend intake_runs with external sync references (for per-target idempotency) and PDF filename
alter table public.intake_runs
  add column if not exists source_filename text null,
  add column if not exists sheet_row_range text null,
  add column if not exists sheet_synced_at timestamptz null,
  add column if not exists gmail_draft_id text null,
  add column if not exists gmail_drafted_at timestamptz null,
  add column if not exists last_sync_error text null;

-- Allow PARTIAL sync_state when one external target succeeds and the other needs retry
alter table public.intake_runs
  drop constraint if exists intake_runs_sync_state_check;

alter table public.intake_runs
  add constraint intake_runs_sync_state_check
  check (sync_state in ('PENDING', 'PARTIAL', 'SYNCED', 'FAILED'));

-- 2. Workspace Webhook Keys (stores SHA-256 hash only, never the plaintext secret)
create table if not exists public.workspace_webhook_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null,
  label text not null default 'Default Inbound Webhook',
  key_prefix text not null,
  key_hash text not null unique,
  revoked_at timestamptz null,
  last_used_at timestamptz null,
  created_at timestamptz not null default now()
);

-- Foreign key, RLS, and partial active-key lookup indexes
create index if not exists idx_workspace_webhook_keys_workspace
  on public.workspace_webhook_keys (workspace_id);

create index if not exists idx_workspace_webhook_keys_owner
  on public.workspace_webhook_keys (owner_user_id);

create index if not exists idx_workspace_webhook_keys_active_hash
  on public.workspace_webhook_keys (key_hash)
  where revoked_at is null;

-- 3. Sync Events (append-only audit trail for every Google Sheets and Gmail Draft attempt)
create table if not exists public.sync_events (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.intake_runs(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null,
  target text not null check (target in ('google_sheets', 'gmail_draft')),
  mode text not null check (mode in ('live', 'dry_run')),
  status text not null check (status in ('SUCCESS', 'SKIPPED_ALREADY_SYNCED', 'SKIPPED_BLOCKED', 'FAILED')),
  external_ref text null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

-- Foreign key, newest-first run audit, and RLS indexes
create index if not exists idx_sync_events_run_created
  on public.sync_events (run_id, created_at desc);

create index if not exists idx_sync_events_workspace
  on public.sync_events (workspace_id);

create index if not exists idx_sync_events_owner
  on public.sync_events (owner_user_id);

-- Explicit least-privilege grants (anonymous completely blocked)
revoke all on table public.workspace_webhook_keys from anon;
revoke all on table public.sync_events from anon;

grant select, insert, update, delete on table public.workspace_webhook_keys to authenticated;
-- sync_events is append-only for audit integrity (no update/delete for authenticated users)
grant select, insert on table public.sync_events to authenticated;

-- Explicit least-privilege grants for server-only inbound webhook role (service_role; no DELETE)
grant usage on schema public to service_role;
grant select on table public.workspaces to service_role;
grant select, update on table public.workspace_webhook_keys to service_role;
grant select, insert, update on table public.intake_runs to service_role;
grant select, insert on table public.verification_flags to service_role;
grant select, insert on table public.sync_events to service_role;

-- Enable Row-Level Security (Drawer Locks)
alter table public.workspace_webhook_keys enable row level security;
alter table public.sync_events enable row level security;

-- Workspace Webhook Keys RLS policies (cached auth.uid() via subselect)
drop policy if exists "webhook_keys_select_own" on public.workspace_webhook_keys;
create policy "webhook_keys_select_own" on public.workspace_webhook_keys
  for select to authenticated
  using ((select auth.uid()) = owner_user_id);

drop policy if exists "webhook_keys_insert_own" on public.workspace_webhook_keys;
create policy "webhook_keys_insert_own" on public.workspace_webhook_keys
  for insert to authenticated
  with check (
    (select auth.uid()) = owner_user_id
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.owner_user_id = (select auth.uid())
    )
  );

drop policy if exists "webhook_keys_update_own" on public.workspace_webhook_keys;
create policy "webhook_keys_update_own" on public.workspace_webhook_keys
  for update to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

drop policy if exists "webhook_keys_delete_own" on public.workspace_webhook_keys;
create policy "webhook_keys_delete_own" on public.workspace_webhook_keys
  for delete to authenticated
  using ((select auth.uid()) = owner_user_id);

-- Sync Events RLS policies (append-only, strict per-user + run ownership)
drop policy if exists "sync_events_select_own" on public.sync_events;
create policy "sync_events_select_own" on public.sync_events
  for select to authenticated
  using ((select auth.uid()) = owner_user_id);

drop policy if exists "sync_events_insert_own" on public.sync_events;
create policy "sync_events_insert_own" on public.sync_events
  for insert to authenticated
  with check (
    (select auth.uid()) = owner_user_id
    and exists (
      select 1 from public.intake_runs r
      where r.id = run_id
        and r.workspace_id = workspace_id
        and r.owner_user_id = (select auth.uid())
    )
  );
