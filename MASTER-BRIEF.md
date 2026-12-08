# Master Execution Brief: Ops Intake Integrator (AI Systems Integration Flagship)

Created: 2026-12-08
Owner: Jay
Goal: Become a confident production full-stack & AI integration developer (zero blind vibe coding) and build a flagship company-level integration asset that unlocks \$5,000+ custom builds toward \$10,000/month.

---

## 1. Business Model (Clear, No Niche Lock-In)
- **What you sell:** Custom AI & software integration into the tools businesses **already use every day** (Gmail/Outlook, PDFs/quotes/forms, Google Sheets/Excel, and CRMs like HubSpot/Salesforce). Clients own the system; staff do not have to learn a bloated new app.
- **Target buyer:** Established B2B companies (\$2M to \$20M/year across any industry: clinics, trades/HVAC, commercial brokerages, agencies, logistics) where staff lose 10 to 20 hours/week re-typing messy emails/PDFs into spreadsheets and CRMs.
- **\$10,000/month math:** Two \$5,000 custom integration builds per month, OR 2 to 3 companies on a \$3,500+/month operations retainer.
- **Existing proof kept live as Proof #1:** `https://cre-launch-engine.vercel.app` (leave as-is while Karlos tests it).

---

## 2. What We Are Building (Flagship System: `Ops Intake Integrator`)
One clean, real-world production pipeline that proves to any business owner in 60 seconds that you can wire AI safely into existing company systems:

1. **Messy Business Input:** Receives an incoming client email, web inquiry form (webhook), or uploaded PDF quote/request.
2. **AI Extraction + Deterministic Verification Gate (Zero Blind Trust):**
   - AI extracts structured fields (`sender`, `company`, `request_type`, `amount`, `deadline`, `summary`).
   - Deterministic TypeScript code checks every extracted field directly against the raw source text. Any missing, ambiguous, or unverified claim is explicitly flagged `NEEDS_HUMAN_CHECK` (never guessed or smoothed over).
3. **Sync Into Existing Business Tools:**
   - Appends the verified structured row cleanly into **Google Sheets** (or pushes to a CRM webhook) with duplicate protection (idempotency).
   - Stages a personalized reply in **Gmail Drafts** with explicit `[YOUR CHECKED ANSWER]` blanks for any flagged gap (never auto-sends without human review).
4. **Cloud Database + Audit Dashboard (`Supabase` + `Next.js` + `Vercel`):**
   - **Cloud Filing Cabinet (`Supabase Postgres`):** Permanent storage of every intake run, raw input, extracted fields, verification flags, and sync status.
   - **Login Screen (`Supabase Auth`) + Drawer Locks (`Postgres RLS`):** Multi-company isolation so Company A can never see Company B's data.
   - **Live Audit Screen:** Shows `Verified`, `Flagged for Human Check`, and `Synced` counts with clickable raw-source trail and 1-click retry.

---

## 3. Agent, Model & Skill Operating Map (Sequential, Zero Swarms)

| Role | Model | Installed Skills Used | Exact Responsibility |
|---|---|---|---|
| **1. Architect / Planner** | `Gemini 4 Neon` (`Medium`/`High`) | `supabase-postgres-best-practices`, `create-a-backend` | Designs clean schema, API contracts, and security boundaries before coding |
| **2. Builder / Dev** | `Gemini 4 Hydrogen` (`Medium`) or `Claude Sonnet 5.5` | `react-best-practices`, `supabase`, `vercel-cli`, `ai-sdk`, `verification` | Builds 1 vertical slice at a time, writes `Vitest` tests, deploys & checks live `HTTP 200` |
| **3. High-Stakes Reviewer** | `Claude Opus 5.5` (`Medium`) | `check-twice` | Reserved strictly for \$5,000+ client proposals, major offer rewrites, or rare final architecture reviews (protects tight Opus quota) |
| **4. Human Writer / Demo** | `Claude Sonnet 5.5` | `jay-outreach`, `check-twice` | Writes 60-second LinkedIn/IG demo scripts, landing copy, and short buyer messages |

**Models running *inside* deployed client systems (production APIs, not Antigravity):**
- Plain deterministic TypeScript/Python rules wherever possible (**\$0 token cost**, zero hallucinations).
- Fast/cheap LLM API (`Gemini Flash` or `GPT-4o-mini` via Vercel `ai-sdk`) for structured email/PDF reading.
- Higher-tier API (`Claude Sonnet` / `Gemini Pro`) only when complex document reasoning is needed.

---

## 4. Four-Milestone Build Plan (14 Days, Plain-English Teaching Every Step)

### Milestone 1 (Days 1 to 3): Verified Extraction Engine + Automated Tests + GitHub CI
- **Build:** Next.js TypeScript project in `Business/Products/ops-intake-integrator/`, strict `Zod` schemas, `/api/intake` route, AI extraction + deterministic source-checker that catches missing/hallucinated fields, `Vitest` unit + API test suite, GitHub repo under `jayy8800` with GitHub Actions CI.
- **What Jay learns in plain English:** Server vs browser, strict data validation (`Zod`), how deterministic guardrails catch AI errors, and why automated tests prevent breaking client systems.
- **Done when:** `npm test` and `npm run build` pass green locally and on GitHub Actions.

### Milestone 2 (Days 4 to 6): Cloud Filing Cabinet + Login + Drawer Locks (`Supabase`)
- **Build:** Supabase project (`Jay Workspace`), Postgres migration (`workspaces`, `intake_runs`, `verification_flags`) with indexes & RLS policies, real email login (`Supabase Auth`), and persistent run history.
- **What Jay learns in plain English:** Relational tables (why separate tables beat one giant sheet), environment variables (`.env.local` vs Vercel Env Vars), login sessions, and Row-Level Security drawer locks.
- **Done when:** User signs in, submits an intake, refreshes on another browser/device, and sees only their own saved runs.

### Milestone 3 (Days 7 to 10): Real Existing-System Integrations (PDF + Webhook + Google Sheets + Gmail Drafts)
- **Build:** PDF text extraction, inbound webhook endpoint (so Zapier/Make/website forms can trigger it automatically), Google Sheets row append with duplicate protection (idempotency key), and Gmail Draft staging with `[YOUR CHECKED ANSWER]` blanks.
- **What Jay learns in plain English:** How real webhooks, OAuth APIs, retries, and idempotency work (the exact backbone of \$5,000+ integration builds).
- **Done when:** Dropping a real sample PDF quote or email creates a verified row in Google Sheets + a safe draft in Gmail Drafts with zero duplicates on retry.

### Milestone 4 (Days 11 to 14): Executive Audit UI + Live Vercel Deploy + 60-Second Demo
- **Build:** Clean 2-screen executive dashboard (Submit/Test Intake + Live Audit Log with side-by-side Raw Source vs Verified Fields), deployed live on Vercel (`Uncharted`), clean GitHub README with architecture diagram, and a 60-second recorded video demo.
- **What Jay learns in plain English:** Production environment configuration, Vercel logs/observability, and pitching a live company-level system demo publicly on LinkedIn/IG.
- **Done when:** Live Vercel URL passes full end-to-end verification and 60-second demo video is recorded and ready to ship.

---

## 5. Non-Negotiable Rules (Anti-Loop Guardrails)
1. **No pivoting for 14 days:** Finish all 4 milestones before starting any new tool or side project.
2. **No blind vibe coding:** Every milestone begins with a 2-minute plain-English explanation of what we are building and why before writing code.
3. **One clean thread per milestone:** Start each new milestone in a fresh chat (with `Gemini 4 Hydrogen Medium` or `Claude Sonnet 5.5` for coding) loading ONLY this `MASTER-BRIEF.md` and the milestone's handoff note.
4. **Draft & verify only:** Never auto-send emails or expose client credentials.
