# Handoff - Milestone 3 Architecture Ready (2026-12-09)

## Completed (Step 1 - Architect)
- Created `supabase/migrations/002_integrations_schema.sql`: adds per-target sync tracking (`sheet_row_range`, `gmail_draft_id`, `source_filename`, `PARTIAL` sync_state) on `intake_runs`, `workspace_webhook_keys` (SHA-256 hash only + partial active index), and append-only `sync_events` audit table with strict `TO authenticated` RLS.
- Updated `.env.example` with server-only `SUPABASE_SERVICE_ROLE_KEY` and direct Google OAuth2 variables (`Option A` chosen by Jay).

## Build Contract for Step 2 (Builder)
1. **PDF upload (`POST /api/intake/pdf`):** `unpdf` text extraction (`<= 5 MB`, reject empty/scanned PDFs with `422`), reuse existing Zod + verifier + persistence pipeline.
2. **Webhook keys (`GET/POST/DELETE /api/workspace/webhook-keys`) + Inbound webhook (`POST /api/webhook/intake`):** `x-webhook-key` SHA-256 lookup via server-only admin Supabase client, idempotent save + auto-sync.
3. **Google adapter (`src/lib/integrations/google.ts`) + Sync route (`POST /api/intake/[runId]/sync`):** Direct REST OAuth2 refresh-token exchange, Sheets append with `valueInputOption=RAW` (blocks formula injection), Gmail `/users/me/drafts` ONLY (never `/messages/send`, strip CRLF headers), per-target idempotency, hard-skip Sheets on `BLOCKED`, dry-run fallback when env vars unset.
4. **UI + Tests:** Add PDF upload, Webhook Key panel, Sync/Retry button + external ref badges to `IntakeWorkspace.tsx`; add Vitest unit tests for PDF, webhook key hashing, Google adapter, and partial-failure retry.

## Next Single Action
Switch to `Gemini 4 Hydrogen (Medium)` or `Claude Sonnet 5.5` (or continue here) to implement Step 2 vertically and pass `npm test` + `npm run build`.
