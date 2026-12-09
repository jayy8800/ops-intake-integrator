# Ops Intake Integrator - 60-Second Demo Script & Launch Post Draft

*(Draft only. Review and record/post manually.)*

---

## 1. 60-Second Screen-Recording Script

**Setup before hitting record:**
- Browser Tab 1: Live app (`https://YOUR-VERCEL-URL.vercel.app`) signed in, sitting on **1. Submit & Verify Intake** with the clean KPI strip visible.
- Browser Tab 2: Live Google Sheet (`Intake` tab).
- Browser Tab 3: Gmail -> **Drafts** folder.

### 0:00 to 0:10 - The Problem (Start on Tab 1)
> "Most small and mid-sized teams still have someone spending two hours every morning copying quote requests and PDFs into a spreadsheet, then typing the same follow-up email. And generic AI automations are risky because if AI guesses a number or fires twice, it messes up your tracker or emails a client something wrong."

### 0:10 to 0:25 - Real PDF Quote -> Verified Row + Safe Draft
*(Action: Upload `sample-hvac-quote.pdf` -> click **Verify PDF** -> click **Sync to Google Sheets + Gmail Draft** -> switch to Google Sheet Tab 2, then Gmail Drafts Tab 3)*
> "Here is how I wire this safely into tools a team already uses. I drop in a real PDF quote request. The system reads it, checks every dollar figure, email, and deadline directly against the raw PDF text, drops one clean row into Google Sheets, and stages a reply inside Gmail Drafts. It never auto-sends. A person still reviews and clicks Send."

### 0:25 to 0:45 - Catching an AI Hallucination + Zero Duplicates
*(Action: Switch back to Tab 1 -> click **2. Hallucinated Price Trap (BLOCKED)** -> click **Run Verification Gate** -> click **Inspect Full Audit Trail** -> show Side-by-Side Raw Source vs Verified Fields and Red Flags -> click **Re-check Sync** on the clean PDF run)*
> "Now watch what happens if the AI makes up a quote amount or says something is approved when the email actually says pending. Our deterministic verification gate catches it, marks it BLOCKED, and refuses to write it to Google Sheets. And if a webhook retries or someone clicks Sync twice, idempotency stops duplicate rows and duplicate drafts."

### 0:45 to 1:00 - Calm Close (Show KPI Strip + Webhook Panel)
*(Action: Briefly show the Audit Log + Inbound Webhook Keys panel)*
> "Everything runs inside a locked company database with a full audit trail, and connects directly to Google with zero Zapier task fees. If your team is still moving quote emails, PDFs, or web forms into sheets or a CRM by hand, message me and tell me which workflow eats the most time each week."

---

## 2. Short LinkedIn / IG Post Draft (Under 115 Words)

Most teams still move messy quote emails and PDFs into spreadsheets and CRMs by hand.

Generic AI zaps make people nervous for a good reason: one hallucinated number or one webhook retry can pollute your tracker or email a client the wrong answer.

I built a working intake pipeline to show how to wire AI safely into the tools a team already uses:
- Reads emails, web forms, and real PDF quotes
- Checks every price, email, and deadline against the raw source text before syncing
- Blocks bad or ambiguous runs from touching Google Sheets
- Stages safe replies in Gmail Drafts (never auto-sends) with zero duplicates on retry

Live 60-second walkthrough below. If your team has a repetitive inbox-to-sheet workflow, happy to look at it.
