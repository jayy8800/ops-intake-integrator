"use client";

import React, { useState } from "react";
import type { PersistedIntakeRun, WorkspaceRecord } from "@/lib/persistence";
import type { ExtractedFields, SourceChannelSchema, VerifiedIntakeResult } from "@/lib/schemas";
import type { z } from "zod";

type SourceChannel = z.infer<typeof SourceChannelSchema>;

interface Props {
  supabaseConfigured: boolean;
  userEmail: string | null;
  workspace: WorkspaceRecord | null;
  initialRuns: PersistedIntakeRun[];
}

const SAMPLES: Array<{
  label: string;
  sourceChannel: SourceChannel;
  subject: string;
  senderHint: string;
  rawText: string;
  candidateExtraction?: ExtractedFields;
}> = [
  {
    label: "1. Clean Quote (READY)",
    sourceChannel: "email",
    subject: "HVAC retrofit quote for 1400 King St W",
    senderHint: "Rachel Kim <rachel@northstarmech.ca>",
    rawText:
      "Hi team,\n\nWe need a quote for two rooftop HVAC units at our Mississauga warehouse. Budget is around $18,500 and we need installation completed by 2026-12-20.\n\nBest,\nRachel Kim\nNorthstar Mechanical Inc.\nrachel@northstarmech.ca",
  },
  {
    label: "2. Hallucinated Price Trap (BLOCKED)",
    sourceChannel: "email",
    subject: "Maintenance inquiry",
    senderHint: "Alex Patel <alex@apexlogistics.ca>",
    rawText:
      "Hello, can someone call us next week to look at our warehouse heating unit? Hearing is still pending board review so nothing is approved yet. Thanks, Alex Patel, Apex Logistics Corp.",
    candidateExtraction: {
      senderName: "Alex Patel",
      senderEmail: "alex@apexlogistics.ca",
      companyName: "Apex Logistics Corp.",
      requestType: "quote_request",
      budgetAmount: "$42,000",
      deadlineDate: null,
      summary: "Client approved the $42,000 maintenance contract and is ready to proceed.",
    },
  },
  {
    label: "3. Missing Contact Info (CHECK)",
    sourceChannel: "web_form",
    subject: "Website inquiry",
    senderHint: "",
    rawText:
      "Need pricing for commercial cleaning twice a week for a 4,000 sq ft office near Evans Ave.",
  },
];

function badgeClass(status: string): string {
  if (status === "READY_TO_SYNC") {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  if (status === "BLOCKED") {
    return "bg-red-50 text-red-800 border-red-200";
  }
  return "bg-amber-50 text-amber-800 border-amber-200";
}

export default function IntakeWorkspace({
  supabaseConfigured,
  userEmail,
  workspace,
  initialRuns,
}: Props) {
  const [sourceChannel, setSourceChannel] = useState<SourceChannel>("email");
  const [subject, setSubject] = useState(SAMPLES[0].subject);
  const [senderHint, setSenderHint] = useState(SAMPLES[0].senderHint);
  const [rawText, setRawText] = useState(SAMPLES[0].rawText);
  const [candidateOverride, setCandidateOverride] = useState<ExtractedFields | undefined>(
    undefined
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [latestResult, setLatestResult] = useState<{
    result: VerifiedIntakeResult;
    saved: boolean;
    deduplicated: boolean;
  } | null>(null);
  const [runs, setRuns] = useState<PersistedIntakeRun[]>(initialRuns);
  const [selectedRunId, setSelectedRunId] = useState<string>(initialRuns[0]?.id || "");

  function loadSample(idx: number) {
    const s = SAMPLES[idx];
    setSourceChannel(s.sourceChannel);
    setSubject(s.subject);
    setSenderHint(s.senderHint);
    setRawText(s.rawText);
    setCandidateOverride(s.candidateExtraction);
    setError("");
  }

  async function refreshRuns() {
    if (!supabaseConfigured) return;
    const res = await fetch("/api/intake", { method: "GET" });
    if (res.ok) {
      const data = (await res.json()) as { runs?: PersistedIntakeRun[] };
      if (Array.isArray(data.runs)) {
        setRuns(data.runs);
        if (data.runs.length > 0) {
          setSelectedRunId(data.runs[0].id);
        }
      }
    }
  }

  async function handleRunVerification(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        sourceChannel,
        subject,
        senderHint,
        rawText,
      };
      if (candidateOverride) {
        payload.candidateExtraction = candidateOverride;
      }

      const res = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification request failed");
        return;
      }

      setLatestResult({
        result: data.result,
        saved: Boolean(data.saved),
        deduplicated: Boolean(data.deduplicated),
      });

      if (data.saved) {
        await refreshRuns();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setSubmitting(false);
    }
  }

  const selectedRun = runs.find((r) => r.id === selectedRunId) || runs[0] || null;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#13243B]">
      {/* Top Bar */}
      <header className="bg-[#13243B] text-white">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm tracking-tight">Ops Intake Integrator</span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-white/15 text-slate-200">
                Milestone 2
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              {workspace
                ? `Locked Workspace: ${workspace.name}`
                : "Deterministic AI Verification Gate + Cloud Audit History"}
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {userEmail ? (
              <>
                <span className="text-slate-200">{userEmail}</span>
                <form action="/auth/signout" method="post">
                  <button
                    type="submit"
                    className="bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-lg font-medium cursor-pointer"
                  >
                    Sign Out
                  </button>
                </form>
              </>
            ) : (
              <span className="bg-amber-400/20 text-amber-200 border border-amber-300/30 px-2.5 py-1 rounded-lg">
                Local preview mode (connect Supabase in .env.local for cloud saves)
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {!supabaseConfigured && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-xs space-y-1">
            <p className="font-semibold">Cloud database not connected yet</p>
            <p>
              Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to <code>.env.local</code>, run{" "}
              <code>supabase/migrations/001_ops_intake_schema.sql</code> in Supabase SQL Editor, and
              restart <code>npm run dev</code> to activate login and locked Postgres persistence.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Submit Messy Intake */}
          <section className="lg:col-span-6 bg-white border border-[#D9DEE7] rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold">Test Intake Verification</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Runs deterministic checks against the raw message text before anything can sync to a
                client CRM.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {SAMPLES.map((s, idx) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => loadSample(idx)}
                  className="text-xs font-medium bg-[#F2F4F7] hover:bg-[#E6EAF0] border border-[#D9DEE7] px-2.5 py-1.5 rounded-lg cursor-pointer"
                >
                  {s.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleRunVerification} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Source Channel</label>
                  <select
                    value={sourceChannel}
                    onChange={(e) => setSourceChannel(e.target.value as SourceChannel)}
                    className="w-full text-xs border border-[#D9DEE7] rounded-lg px-2.5 py-2 bg-white"
                  >
                    <option value="email">Email</option>
                    <option value="web_form">Web Form</option>
                    <option value="pdf_text">PDF Quote Text</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Sender Hint</label>
                  <input
                    type="text"
                    value={senderHint}
                    onChange={(e) => {
                      setSenderHint(e.target.value);
                      setCandidateOverride(undefined);
                    }}
                    placeholder="Name <email@company.com>"
                    className="w-full text-xs border border-[#D9DEE7] rounded-lg px-2.5 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setCandidateOverride(undefined);
                  }}
                  placeholder="Quote request..."
                  className="w-full text-xs border border-[#D9DEE7] rounded-lg px-2.5 py-2"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Raw Client Message</label>
                <textarea
                  required
                  rows={5}
                  value={rawText}
                  onChange={(e) => {
                    setRawText(e.target.value);
                    setCandidateOverride(undefined);
                  }}
                  className="w-full text-xs border border-[#D9DEE7] rounded-lg px-3 py-2 font-mono"
                />
              </div>

              {candidateOverride && (
                <div className="text-[11px] bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2">
                  Simulated hallucinated AI output attached ($42,000 + false approval claim) so you
                  can watch the deterministic gate catch and block it.
                </div>
              )}

              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#13243B] hover:bg-[#1e3556] disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-lg transition cursor-pointer"
              >
                {submitting ? "Verifying & Saving..." : "Run Verification Gate"}
              </button>
            </form>

            {latestResult && (
              <div className="border-t border-[#E6EAF0] pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded border ${badgeClass(
                      latestResult.result.overallStatus
                    )}`}
                  >
                    {latestResult.result.overallStatus}
                  </span>
                  <span className="text-xs text-[#64748B]">
                    {latestResult.saved
                      ? latestResult.deduplicated
                        ? "Duplicate retry caught (returned existing Postgres row)"
                        : "Saved to Supabase Postgres"
                      : "Verified locally (not yet saved to cloud)"}
                  </span>
                </div>

                {latestResult.result.flags.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold">Flags Caught:</p>
                    {latestResult.result.flags.map((f, i) => (
                      <div
                        key={`${f.code}-${i}`}
                        className="text-xs bg-slate-50 border border-[#D9DEE7] rounded-lg px-3 py-2"
                      >
                        <span className="font-semibold uppercase mr-1.5">[{f.severity}]</span>
                        <code className="mr-1.5">{f.code}</code>
                        <span className="text-[#475569]">{f.message}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3 text-xs space-y-1">
                  <p className="font-semibold text-[#13243B]">Safe Reply Draft (Never Auto-Sent)</p>
                  <p className="text-[#475569]">
                    To: {latestResult.result.safeReplyDraft.to || "[MISSING RECIPIENT]"}
                  </p>
                  <p className="text-[#475569]">
                    Subject: {latestResult.result.safeReplyDraft.subject}
                  </p>
                  <pre className="whitespace-pre-wrap font-sans text-[#13243B] mt-2">
                    {latestResult.result.safeReplyDraft.body}
                  </pre>
                </div>
              </div>
            )}
          </section>

          {/* Right: Persistent Cloud History */}
          <section className="lg:col-span-6 bg-white border border-[#D9DEE7] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">Saved Runs in Supabase ({runs.length})</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Refresh the page or open another browser to verify cloud persistence and RLS locks.
                </p>
              </div>
              {supabaseConfigured && (
                <button
                  type="button"
                  onClick={refreshRuns}
                  className="text-xs font-semibold bg-[#F2F4F7] hover:bg-[#E6EAF0] border border-[#D9DEE7] px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  Refresh
                </button>
              )}
            </div>

            {runs.length === 0 ? (
              <div className="border border-dashed border-[#D9DEE7] rounded-xl p-8 text-center text-xs text-[#64748B]">
                No saved runs in this workspace yet. Run any sample on the left to write your first
                verified row into Postgres.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {runs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRunId(r.id)}
                    className={`w-full text-left border rounded-lg p-3 transition cursor-pointer ${
                      selectedRun?.id === r.id
                        ? "border-[#13243B] bg-[#F8FAFC]"
                        : "border-[#E6EAF0] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">
                        {r.subject || "(No subject)"}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border shrink-0 ${badgeClass(
                          r.status
                        )}`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-1">
                      {r.extracted_json.companyName || "Unknown company"} ·{" "}
                      {r.extracted_json.budgetAmount || "No amount"} ·{" "}
                      {r.verification_flags.length} flag(s) ·{" "}
                      {new Date(r.created_at).toLocaleString()}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {selectedRun && (
              <div className="border-t border-[#E6EAF0] pt-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Audit Trail: Selected Run</span>
                  <code className="text-[11px] text-[#64748B]">
                    key: {selectedRun.idempotency_key}
                  </code>
                </div>
                <div className="grid grid-cols-2 gap-2 bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3">
                  <div>
                    <span className="text-[#64748B]">Sender:</span>{" "}
                    <strong>{selectedRun.extracted_json.senderName || "Missing"}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Email:</span>{" "}
                    <strong>{selectedRun.extracted_json.senderEmail || "Missing"}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Company:</span>{" "}
                    <strong>{selectedRun.extracted_json.companyName || "Missing"}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Budget:</span>{" "}
                    <strong>{selectedRun.extracted_json.budgetAmount || "None"}</strong>
                  </div>
                </div>
                {selectedRun.verification_flags.length > 0 && (
                  <div className="space-y-1">
                    {selectedRun.verification_flags.map((f) => (
                      <div
                        key={f.id}
                        className="bg-red-50/60 border border-red-200/70 rounded px-2.5 py-1.5 text-[11px]"
                      >
                        <strong>{f.code}:</strong> {f.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
