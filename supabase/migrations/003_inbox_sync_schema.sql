-- Milestone 5: Live Gmail Inbox Auto-Capture (Ops-Intake Label) + Playbook Modes
-- Run this SQL once in Supabase Dashboard -> SQL Editor -> New Query -> Run

alter table public.intake_runs
  add column if not exists gmail_message_id text null,
  add column if not exists gmail_thread_id text null,
  add column if not exists playbook text not null default 'b2b_quotes';

alter table public.intake_runs
  drop constraint if exists intake_runs_playbook_check;

alter table public.intake_runs
  add constraint intake_runs_playbook_check
  check (playbook in ('creator_agency', 'b2b_quotes', 'real_estate'));

-- Partial unique index: strictly prevents processing the same Gmail message twice
-- while allowing unlimited non-Gmail runs (PDF uploads / webhooks where gmail_message_id is NULL)
create unique index if not exists idx_intake_runs_workspace_gmail_msg
  on public.intake_runs (workspace_id, gmail_message_id)
  where gmail_message_id is not null;
