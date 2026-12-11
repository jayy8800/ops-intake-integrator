# Ops Intake Integrator

**Live Interactive Demo:** https://ops-intake-integrator.vercel.app

Production full-stack **Creator & Revenue Deal Verification Engine** built with **Next.js 15**, **Supabase Postgres + Row-Level Security**, model-agnostic structured extraction (with `$0` deterministic fallback), a **Deterministic Policy & Source-Verification Gate**, and **multi-destination sync adapters** (Airtable, Google Sheets, Slack `#deals-pipeline`, and threaded Gmail Drafts).

Built for high-volume creator, UGC, and talent management agencies so inbound brand deals are checked word-for-word against raw messages and active roster exclusivity rules before touching any tracker or inbox.

---

## Architecture

```mermaid
flowchart LR
    A["Inbound Channels<br/>(Gmail Labels, PDF Briefs, Webhooks)"] --> B["Typed Validation +<br/>unpdf Text Extraction"]
    B --> C["Model-Agnostic Extraction<br/>(Canonical Deal JSON)"]
    C --> D["Deterministic Policy Gate<br/>(Rate Grounding, Exclusivity Conflicts,<br/>Usage/AI-Likeness & Approval Guard)"]
    D --> E["Supabase Postgres State Store<br/>(RLS Isolation + Idempotent Checkpoint)"]
    E -->|"VERIFIED / CHECK"| F["Multi-Destination Sync Bus<br/>(Airtable · Google Sheets · Slack)"]
    E -->|"BLOCKED / CONFLICT"| G["Hard-Skip CRM & Sheets<br/>(Slack Risk Alert Only)"]
    E --> H["Human-in-the-Loop Drafts<br/>(Threaded Gmail Drafts Only)"]
    F --> I["Append-Only Audit Trail<br/>& Deal Inspector UI"]
    G --> I
    H --> I
```

---

## Security & Reliability Guardrails

| Risk | Production Control Implemented |
|---|---|
| **AI hallucinations (fake prices, premature approvals)** | Deterministic source-verification gate (`src/lib/verifier.ts`) checks every extracted dollar figure, email, date, and approval claim directly against the raw input. Hallucinated amounts or premature approvals are marked `BLOCKED` and hard-skipped from Google Sheets. |
| **Duplicate rows / drafts on webhook retries** | Deterministic SHA-256 `idempotency_key` (`unique (workspace_id, idempotency_key)`) plus per-target external reference tracking (`sheet_row_range`, `gmail_draft_id`). Partial failures enter `PARTIAL` state so retries only execute the missing target. |
| **Multi-company data leaks** | Supabase Auth + Postgres Row-Level Security (`TO authenticated` using cached `(select auth.uid()) = owner_user_id`), `anon` revoked, and explicit least-privilege `service_role` grants (no `DELETE`) for inbound webhooks. |
| **Webhook key exposure** | `POST /api/workspace/webhook-keys` returns the `oii_wh_...` secret once and stores only its SHA-256 hash (`workspace_webhook_keys`) with soft revocation (`revoked_at`). |
| **Spreadsheet formula injection** | Google Sheets appends force `valueInputOption=RAW` so untrusted cells starting with `=HYPERLINK(...)` or `=IMPORTXML(...)` are stored strictly as plain text. |
| **Accidental auto-sending / header injection** | Gmail integration calls `/gmail/v1/users/me/drafts` exclusively (`/messages/send` is never present), strips CRLF characters from headers, omits `To:` if `senderEmail` is flagged, and inserts explicit `[YOUR CHECKED ...]` blanks for human review. |

---

## Tech Stack
- **Frontend & API:** Next.js 15 (App Router, TypeScript, Tailwind CSS)
- **Validation & Testing:** Zod + Vitest (`40` unit & integration tests + GitHub Actions CI)
- **Database & Auth:** Supabase Postgres (`@supabase/ssr`, RLS migrations in `supabase/migrations/`)
- **Document Parsing:** `unpdf` (serverless-safe PDF extraction, `<= 5 MB`, rejects empty/scanned PDFs with `422`)
- **AI Extraction:** Gemini 3.5 Flash-Lite REST API (optional `GEMINI_API_KEY`) with automatic `$0` deterministic fallback
- **External Integrations:** Direct Google OAuth2 refresh-token exchange + Sheets v4 + Gmail v1 Drafts REST (zero heavy SDK bloat)

---

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your Supabase, Google OAuth2, and optional `GEMINI_API_KEY` values (never commit `.env.local`).
3. Run all 3 SQL migrations in **Supabase SQL Editor** in order:
   - `supabase/migrations/001_ops_intake_schema.sql`
   - `supabase/migrations/002_integrations_schema.sql`
   - `supabase/migrations/003_inbox_sync_schema.sql`
4. Run automated tests and start locally:
   ```bash
   npm test
   npm run build
   npm run dev
   ```

## Inbound Webhook Example

Generate a key in the **Executive Audit Log -> Inbound Webhook Keys** panel, then send any external inquiry:

```bash
curl -s -X POST https://YOUR-APP.vercel.app/api/webhook/intake \
  -H "Content-Type: application/json" \
  -H "x-webhook-key: oii_wh_YOUR_KEY" \
  --data-binary '{"sourceChannel":"web_form","subject":"Warehouse Plumbing Quote","senderHint":"Sam Lee (sam@harbourlogistics.ca)","rawText":"Hi, Harbour Logistics needs emergency pipe repair. Budget is $9,400 and deadline is 2026-12-18. Contact sam@harbourlogistics.ca"}'
```
