"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { ExtractionEngine } from "@/lib/ai-extractor";
import { PLAYBOOK_LIST, PLAYBOOKS } from "@/lib/playbooks";
import type { ExtractedFields, PlaybookId, VerifiedIntakeResult } from "@/lib/schemas";
import DraftPreviewCard from "./DraftPreviewCard";

interface Props {
  isSignedIn: boolean;
  userEmail: string | null;
  geminiConfigured: boolean;
  googleLiveReady: boolean;
}

function verdictStyle(status: string) {
  if (status === "READY_TO_SYNC") {
    return {
      banner: "bg-emerald-50 border-emerald-200/90 text-emerald-950",
      pill: "bg-emerald-600 text-white",
      dot: "bg-emerald-500",
      title: "Verified Ready to Sync",
      subtitle: "Every extracted number, email, and date matched the raw source text.",
    };
  }
  if (status === "BLOCKED") {
    return {
      banner: "bg-red-50 border-red-200/90 text-red-950",
      pill: "bg-red-600 text-white",
      dot: "bg-red-500",
      title: "Blocked by Verification Gate",
      subtitle: "Hallucinated or ungrounded claim caught before touching Google Sheets.",
    };
  }
  return {
    banner: "bg-amber-50 border-amber-200/90 text-amber-950",
    pill: "bg-amber-600 text-white",
    dot: "bg-amber-500",
    title: "Needs Human Check",
    subtitle: "Missing or unverified fields flagged with explicit human blanks in the draft.",
  };
}

function sampleDotColor(idx: number): string {
  if (idx === 0) return "bg-emerald-500";
  if (idx === 1) return "bg-red-500";
  return "bg-amber-500";
}

export default function PublicDemoLanding({
  isSignedIn,
  userEmail,
  geminiConfigured,
  googleLiveReady,
}: Props) {
  const [playbook, setPlaybook] = useState<PlaybookId>("creator_agency");
  const currentPlaybook = PLAYBOOKS[playbook];

  const [subject, setSubject] = useState(currentPlaybook.samples[0].subject);
  const [senderHint, setSenderHint] = useState(currentPlaybook.samples[0].senderHint);
  const [rawText, setRawText] = useState(currentPlaybook.samples[0].rawText);
  const [candidateOverride, setCandidateOverride] = useState<ExtractedFields | undefined>(
    currentPlaybook.samples[0].candidateExtraction
  );
  const [activeSampleIdx, setActiveSampleIdx] = useState<number | null>(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [demoResult, setDemoResult] = useState<{
    result: VerifiedIntakeResult;
    extractionEngine: ExtractionEngine;
    modelUsed: string | null;
  } | null>(null);

  function switchPlaybook(next: PlaybookId) {
    setPlaybook(next);
    const first = PLAYBOOKS[next].samples[0];
    setSubject(first.subject);
    setSenderHint(first.senderHint);
    setRawText(first.rawText);
    setCandidateOverride(first.candidateExtraction);
    setActiveSampleIdx(0);
    setError("");
    setDemoResult(null);
  }

  function loadSample(idx: number) {
    const s = currentPlaybook.samples[idx];
    setSubject(s.subject);
    setSenderHint(s.senderHint);
    setRawText(s.rawText);
    setCandidateOverride(s.candidateExtraction);
    setActiveSampleIdx(idx);
    setError("");
  }

  async function handleRunSandbox(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        sourceChannel: "email",
        playbook,
        subject,
        senderHint,
        rawText,
      };
      if (candidateOverride) {
        payload.candidateExtraction = candidateOverride;
      }

      const res = await fetch("/api/demo/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification failed");
        return;
      }

      setDemoResult({
        result: data.result,
        extractionEngine: data.extractionEngine,
        modelUsed: data.modelUsed || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  const verdict = demoResult ? verdictStyle(demoResult.result.overallStatus) : null;

  return (
    <div className="min-h-screen bg-[#FAFAFB] text-slate-950">
      {/* Glass Sticky Navbar */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-white/85 border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-950 text-white flex items-center justify-center shadow-xs">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path
                  d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm tracking-tight text-slate-950">
                Ops Intake Integrator
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Sandbox
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <a
              href="https://github.com/jayy8800/ops-intake-integrator"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-950 font-medium transition"
            >
              GitHub
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M7 17 17 7M7 7h10v10" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
            {isSignedIn ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 bg-slate-950 hover:bg-slate-800 text-white font-medium px-4 py-2 rounded-xl shadow-xs transition"
              >
                Open Workspace
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M5 12h14M12 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 bg-slate-950 hover:bg-slate-800 text-white font-medium px-4 py-2 rounded-xl shadow-xs transition"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Band with Subtle Dot Grid */}
      <div className="bg-dot-grid border-b border-slate-200/70">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-10 space-y-8">
          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/90 text-slate-700 px-2.5 py-1 rounded-full shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {geminiConfigured ? "Live Gemini Flash + Deterministic Gate" : "Deterministic Gate"}
              </span>
              <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/90 text-slate-700 px-2.5 py-1 rounded-full shadow-2xs">
                {googleLiveReady
                  ? "Direct Google Sheets + Gmail Drafts"
                  : "Zero Auto-Send Architecture"}
              </span>
              <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/90 text-slate-700 px-2.5 py-1 rounded-full shadow-2xs">
                Postgres RLS + SHA-256 Webhooks
              </span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-semibold tracking-[-0.03em] text-slate-950 leading-[1.08]">
              AI intake your team can actually trust with real client money.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              Pulls inbound emails, PDF quotes, and webhooks directly into Google Sheets and
              threaded Gmail Drafts. Every extracted price, email, and deadline is checked
              deterministically against the raw source before anything syncs.
            </p>
          </div>

          {/* Sleek 4-Step Connected Pipeline */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {[
              {
                num: "01",
                title: "Capture",
                desc: "Scoped Gmail label, PDF upload, or SHA-256 webhook.",
                icon: (
                  <path
                    d="M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ),
              },
              {
                num: "02",
                title: "Verify Gate",
                desc: "Gemini Flash extracts; code blocks fake prices or approvals.",
                icon: (
                  <>
                    <path
                      d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                  </>
                ),
              },
              {
                num: "03",
                title: "Sync Cleanly",
                desc: "Appends 1 verified row to Sheets (RAW) with zero duplicates.",
                icon: (
                  <>
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M3 9h18M3 15h18M9 3v18" strokeLinecap="round" />
                  </>
                ),
              },
              {
                num: "04",
                title: "Stage Draft",
                desc: "Creates threaded Gmail Draft with human blanks. Never sends.",
                icon: (
                  <>
                    <rect width="20" height="16" x="2" y="4" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </>
                ),
              },
            ].map((s) => (
              <div
                key={s.num}
                className="bg-white/95 border border-slate-200/80 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      {s.icon}
                    </svg>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-slate-400">{s.num}</span>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-950">{s.title}</p>
                  <p className="text-[12px] text-slate-500 mt-0.5 leading-snug">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Playground Section */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-950">
              Try the Live Verification Gate
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Zero login required. Stateless sandbox: nothing typed here touches a database or
              external inbox.
            </p>
          </div>

          {/* Segmented Playbook Switcher */}
          <div className="inline-flex flex-wrap bg-slate-200/70 p-1 rounded-xl gap-1">
            {PLAYBOOK_LIST.map((pb) => (
              <button
                key={pb.id}
                type="button"
                onClick={() => switchPlaybook(pb.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition cursor-pointer ${
                  playbook === pb.id
                    ? "bg-white text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {pb.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Input Card */}
          <div className="lg:col-span-6 card-elevated rounded-2xl border border-slate-200/80 p-6 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-950">{currentPlaybook.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{currentPlaybook.subtitle}</p>
            </div>

            {/* Scenario Chips */}
            <div className="flex flex-wrap gap-2">
              {currentPlaybook.samples.map((s, idx) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => loadSample(idx)}
                  className={`inline-flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full border transition cursor-pointer ${
                    activeSampleIdx === idx
                      ? "bg-slate-950 text-white border-slate-950 shadow-2xs"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${sampleDotColor(idx)}`} />
                  {s.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleRunSandbox} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 uppercase tracking-wide">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => {
                      setSubject(e.target.value);
                      setCandidateOverride(undefined);
                      setActiveSampleIdx(null);
                    }}
                    className="w-full text-xs bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-950/10 focus:border-slate-400 transition"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 uppercase tracking-wide">
                    Sender / Reply-To
                  </label>
                  <input
                    type="text"
                    value={senderHint}
                    onChange={(e) => {
                      setSenderHint(e.target.value);
                      setCandidateOverride(undefined);
                      setActiveSampleIdx(null);
                    }}
                    placeholder="Name <email@domain.com>"
                    className="w-full text-xs bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-950/10 focus:border-slate-400 transition"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-medium text-slate-600 uppercase tracking-wide">
                    Raw Client Email or Inquiry
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">
                    {rawText.length}/3000
                  </span>
                </div>
                <textarea
                  required
                  rows={6}
                  maxLength={3000}
                  value={rawText}
                  onChange={(e) => {
                    setRawText(e.target.value);
                    setCandidateOverride(undefined);
                    setActiveSampleIdx(null);
                  }}
                  className="w-full text-xs leading-relaxed bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-3 font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-950/10 focus:border-slate-400 transition"
                />
              </div>

              {candidateOverride && (
                <div className="flex items-start gap-2.5 text-xs bg-red-50/90 border border-red-200/90 text-red-900 rounded-xl px-3.5 py-2.5">
                  <svg className="w-4 h-4 text-red-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                    <path d="M12 9v4M12 17h.01" strokeLinecap="round" />
                  </svg>
                  <span>
                    <strong>Hallucination trap active:</strong> Simulated bad AI output (
                    {candidateOverride.budgetAmount} + false approval) attached so you can watch the
                    deterministic gate catch and block it.
                  </span>
                </div>
              )}

              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium py-3 rounded-xl shadow-xs transition cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path
                    d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {loading ? "Verifying Against Source..." : "Run Live Verification Gate"}
              </button>
            </form>
          </div>

          {/* Right: Live Verdict Card */}
          <div className="lg:col-span-6 card-elevated rounded-2xl border border-slate-200/80 p-6 min-h-[460px] flex flex-col">
            {!demoResult || !verdict ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center text-slate-700">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path
                      d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div className="space-y-1 max-w-sm">
                  <p className="text-sm font-semibold text-slate-950">
                    Ready to Verify Any Inbound Email
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Click <strong>Run Live Verification Gate</strong> on the left to watch real AI
                    extraction, deterministic hallucination blocking, and safe draft staging in
                    action.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Color-coded Verdict Header */}
                <div className={`rounded-xl border p-4 flex items-start justify-between gap-3 ${verdict.banner}`}>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${verdict.pill}`}>
                        {demoResult.result.overallStatus}
                      </span>
                      <span className="text-[11px] opacity-75 font-medium">
                        {demoResult.extractionEngine === "gemini_flash"
                          ? `Gemini (${demoResult.modelUsed || "Flash"})`
                          : demoResult.extractionEngine === "candidate_override"
                            ? "Hallucination Test"
                            : "Deterministic Rules"}
                      </span>
                    </div>
                    <p className="text-sm font-semibold pt-1">{verdict.title}</p>
                    <p className="text-xs opacity-80">{verdict.subtitle}</p>
                  </div>
                </div>

                {/* Structured Verified Fields Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    {
                      label: currentPlaybook.fieldLabels.company,
                      val: demoResult.result.extracted.companyName,
                      flagged: demoResult.result.flags.some((f) => f.field === "companyName"),
                    },
                    {
                      label: "Contact",
                      val: demoResult.result.extracted.senderName,
                      flagged: false,
                    },
                    {
                      label: "Reply Email",
                      val: demoResult.result.extracted.senderEmail,
                      flagged: demoResult.result.flags.some((f) => f.field === "senderEmail"),
                    },
                    {
                      label: currentPlaybook.fieldLabels.budget,
                      val: demoResult.result.extracted.budgetAmount,
                      flagged: demoResult.result.flags.some((f) => f.field === "budgetAmount"),
                    },
                    {
                      label: currentPlaybook.fieldLabels.deadline,
                      val: demoResult.result.extracted.deadlineDate,
                      flagged: demoResult.result.flags.some((f) => f.field === "deadlineDate"),
                    },
                    {
                      label: "Sheet Sync Rule",
                      val:
                        demoResult.result.overallStatus === "BLOCKED"
                          ? "Hard-Skipped"
                          : "Safe (RAW)",
                      flagged: demoResult.result.overallStatus === "BLOCKED",
                    },
                  ].map((field) => (
                    <div
                      key={field.label}
                      className={`rounded-xl border px-3 py-2.5 text-xs ${
                        field.flagged
                          ? "bg-red-50/60 border-red-200/80"
                          : "bg-slate-50/70 border-slate-200/70"
                      }`}
                    >
                      <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                        {field.label}
                      </span>
                      <span
                        className={`block font-semibold mt-0.5 truncate ${
                          field.flagged
                            ? "text-red-800"
                            : field.val
                              ? "text-slate-950"
                              : "text-slate-400"
                        }`}
                      >
                        {field.val || "Not stated"}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Flags Caught */}
                {demoResult.result.flags.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700">
                      Guardrail Flags Caught ({demoResult.result.flags.length})
                    </p>
                    <div className="space-y-1.5">
                      {demoResult.result.flags.map((f, i) => (
                        <div
                          key={`${f.code}-${i}`}
                          className="flex items-start gap-2 text-xs bg-red-50/80 border border-red-200/80 rounded-xl px-3 py-2"
                        >
                          <span className="font-mono text-[10px] font-semibold uppercase bg-red-600 text-white px-1.5 py-0.5 rounded shrink-0 mt-0.5">
                            {f.severity}
                          </span>
                          <div className="text-slate-700">
                            <code className="font-mono text-[11px] font-semibold text-red-900 mr-1.5">
                              {f.code}
                            </code>
                            {f.message}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Gmail Draft Preview Window */}
                <DraftPreviewCard
                  to={demoResult.result.safeReplyDraft.to}
                  subject={demoResult.result.safeReplyDraft.subject}
                  body={demoResult.result.safeReplyDraft.body}
                />
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
