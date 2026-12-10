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
      box: "bg-emerald-50 border-emerald-200 text-emerald-950",
      badge: "bg-emerald-600 text-white",
      label: "Verified & Ready",
      subtitle: "Every extracted price, email, and date matched the original message word-for-word.",
    };
  }
  if (status === "BLOCKED") {
    return {
      box: "bg-red-50 border-red-200 text-red-950",
      badge: "bg-red-600 text-white",
      label: "Stopped Before Sheets",
      subtitle: "An unverified price or claim was caught before writing to Google Sheets.",
    };
  }
  return {
    box: "bg-amber-50 border-amber-200 text-amber-950",
    badge: "bg-amber-600 text-white",
    label: "Needs Human Check",
    subtitle: "Missing details were flagged with clear blanks in the reply draft.",
  };
}

function sampleDotColor(idx: number): string {
  if (idx === 0) return "bg-emerald-500";
  if (idx === 1) return "bg-red-500";
  return "bg-amber-500";
}

export default function PublicDemoLanding({
  isSignedIn,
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
        setError(data.error || "Check failed");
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
    <div className="min-h-screen bg-[#FAFAFB] text-zinc-950">
      {/* Crisp Minimal Top Nav */}
      <header className="sticky top-0 z-30 bg-white border-b border-zinc-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-zinc-950 text-white font-mono text-xs font-bold flex items-center justify-center">
              OI
            </div>
            <span className="font-semibold text-sm tracking-tight text-zinc-950">
              Ops Intake
            </span>
            <span className="hidden sm:inline-block text-[11px] font-medium text-zinc-500 border-l border-zinc-200 pl-2.5">
              Verified Email &amp; PDF Intake
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <a
              href="https://github.com/jayy8800/ops-intake-integrator"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-950 font-medium transition"
            >
              GitHub ↗
            </a>
            {isSignedIn ? (
              <Link
                href="/dashboard"
                className="bg-zinc-950 hover:bg-zinc-800 text-white font-medium px-3.5 py-1.5 rounded-md transition"
              >
                Open Workspace
              </Link>
            ) : (
              <Link
                href="/login"
                className="bg-zinc-950 hover:bg-zinc-800 text-white font-medium px-3.5 py-1.5 rounded-md transition"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Clean Hero Header (No dot grids, no fluff) */}
      <section className="bg-white border-b border-zinc-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="max-w-3xl space-y-3">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-zinc-950 leading-tight">
              Turn messy client emails into checked Sheet rows and Gmail drafts.
            </h1>
            <p className="text-sm sm:text-[15px] text-zinc-600 leading-relaxed max-w-2xl">
              Reads incoming emails, web forms, and PDF quotes, verifies every dollar amount, email
              address, and deadline word-for-word against the original message, logs clean rows to
              Google Sheets, and prepares a reply draft in Gmail without ever auto-sending.
            </p>
          </div>

          {/* Hairline 4-Step Flow Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-4 border border-zinc-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 bg-[#FAFAFB]">
            {[
              {
                num: "01",
                title: "Capture",
                desc: "Watches a Gmail label, PDF upload, or website form.",
              },
              {
                num: "02",
                title: "Verify Facts",
                desc: geminiConfigured
                  ? "AI reads the message; code blocks fake prices or claims."
                  : "Checks every price, email, and date against the source.",
              },
              {
                num: "03",
                title: "Log Clean Row",
                desc: googleLiveReady
                  ? "Appends 1 clean row to Google Sheets with zero duplicates."
                  : "Logs verified fields cleanly with duplicate protection.",
              },
              {
                num: "04",
                title: "Stage Reply Draft",
                desc: "Saves a reply draft in Gmail with blanks for you to review.",
              },
            ].map((step) => (
              <div key={step.num} className="p-4 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-zinc-400">
                    {step.num}
                  </span>
                  <span className="text-xs font-semibold text-zinc-950">{step.title}</span>
                </div>
                <p className="text-xs text-zinc-500 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Live Tester */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-zinc-950">
              Try it on a real message
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              No sign-in needed. Nothing you test here is saved or sent anywhere.
            </p>
          </div>

          {/* Playbook Switcher */}
          <div className="inline-flex flex-wrap bg-zinc-200/70 p-0.5 rounded-lg gap-0.5">
            {PLAYBOOK_LIST.map((pb) => (
              <button
                key={pb.id}
                type="button"
                onClick={() => switchPlaybook(pb.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition cursor-pointer ${
                  playbook === pb.id
                    ? "bg-white text-zinc-950 shadow-2xs"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                {pb.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Message Input */}
          <section className="lg:col-span-6 bg-white rounded-lg border border-zinc-200 p-5 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {currentPlaybook.samples.map((s, idx) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => loadSample(idx)}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border transition cursor-pointer ${
                    activeSampleIdx === idx
                      ? "bg-zinc-950 text-white border-zinc-950"
                      : "bg-zinc-50 hover:bg-zinc-100 text-zinc-700 border-zinc-200"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${sampleDotColor(idx)}`} />
                  {s.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleRunSandbox} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-zinc-600">Subject</label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => {
                      setSubject(e.target.value);
                      setCandidateOverride(undefined);
                      setActiveSampleIdx(null);
                    }}
                    className="w-full text-xs bg-zinc-50 focus:bg-white border border-zinc-200 rounded-md px-3 py-2 text-zinc-900 focus:outline-none focus:border-zinc-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-zinc-600">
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
                    className="w-full text-xs bg-zinc-50 focus:bg-white border border-zinc-200 rounded-md px-3 py-2 text-zinc-900 focus:outline-none focus:border-zinc-400"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-medium text-zinc-600">
                    Incoming Email or Inquiry
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400">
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
                  className="w-full text-xs leading-relaxed bg-zinc-50 focus:bg-white border border-zinc-200 rounded-md px-3 py-2.5 font-mono text-zinc-800 focus:outline-none focus:border-zinc-400"
                />
              </div>

              {candidateOverride && (
                <div className="text-xs bg-red-50 border border-red-200 text-red-900 rounded-md px-3 py-2">
                  <strong>Test trap active:</strong> Simulated wrong AI price (
                  {candidateOverride.budgetAmount}) attached so you can see the check block it
                  before Google Sheets.
                </div>
              )}

              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-medium py-2.5 rounded-md transition cursor-pointer"
              >
                {loading ? "Checking against original text..." : "Check Message & Preview Draft"}
              </button>
            </form>
          </section>

          {/* Right: Checked Output */}
          <section className="lg:col-span-6 bg-white rounded-lg border border-zinc-200 p-5 min-h-[430px] flex flex-col">
            {!demoResult || !verdict ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10 border border-dashed border-zinc-200 rounded-md bg-[#FAFAFB] space-y-2">
                <p className="text-sm font-semibold text-zinc-900">
                  See how every detail gets checked
                </p>
                <p className="text-xs text-zinc-500 max-w-sm leading-relaxed">
                  Pick any sample on the left or paste your own inquiry email, then click{" "}
                  <strong>Check Message &amp; Preview Draft</strong>.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Verdict Banner */}
                <div className={`rounded-md border px-4 py-3 ${verdict.box}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${verdict.badge}`}>
                      {verdict.label}
                    </span>
                    <span className="font-mono text-[11px] opacity-70">
                      {demoResult.extractionEngine === "gemini_flash"
                        ? demoResult.modelUsed || "Gemini Flash"
                        : demoResult.extractionEngine === "candidate_override"
                          ? "Hallucination Test"
                          : "Rule Engine"}
                    </span>
                  </div>
                  <p className="text-xs mt-1.5 opacity-90">{verdict.subtitle}</p>
                </div>

                {/* Checked Details Table */}
                <div className="border border-zinc-200 rounded-md divide-y divide-zinc-200/80 overflow-hidden">
                  {[
                    {
                      label: currentPlaybook.fieldLabels.company,
                      val: demoResult.result.extracted.companyName,
                      flagged: demoResult.result.flags.some((f) => f.field === "companyName"),
                      mono: false,
                    },
                    {
                      label: "Contact",
                      val: demoResult.result.extracted.senderName,
                      flagged: false,
                      mono: false,
                    },
                    {
                      label: "Reply Email",
                      val: demoResult.result.extracted.senderEmail,
                      flagged: demoResult.result.flags.some((f) => f.field === "senderEmail"),
                      mono: true,
                    },
                    {
                      label: currentPlaybook.fieldLabels.budget,
                      val: demoResult.result.extracted.budgetAmount,
                      flagged: demoResult.result.flags.some((f) => f.field === "budgetAmount"),
                      mono: true,
                    },
                    {
                      label: currentPlaybook.fieldLabels.deadline,
                      val: demoResult.result.extracted.deadlineDate,
                      flagged: demoResult.result.flags.some((f) => f.field === "deadlineDate"),
                      mono: false,
                    },
                    {
                      label: "Google Sheet Action",
                      val:
                        demoResult.result.overallStatus === "BLOCKED"
                          ? "Skipped (protected)"
                          : "Ready to log",
                      flagged: demoResult.result.overallStatus === "BLOCKED",
                      mono: false,
                    },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className={`px-3.5 py-2 flex items-center justify-between gap-3 text-xs ${
                        row.flagged ? "bg-red-50/70" : "bg-white"
                      }`}
                    >
                      <span className="text-zinc-500">{row.label}</span>
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`truncate ${row.mono ? "font-mono" : ""} ${
                            row.flagged
                              ? "font-semibold text-red-700"
                              : row.val
                                ? "font-medium text-zinc-950"
                                : "text-zinc-400"
                          }`}
                        >
                          {row.val || "Not stated"}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 ${
                            row.flagged
                              ? "bg-red-100 text-red-800 border-red-200"
                              : row.val
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-zinc-100 text-zinc-500 border-zinc-200"
                          }`}
                        >
                          {row.flagged ? "Blocked" : row.val ? "Matched" : "Missing"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Flags */}
                {demoResult.result.flags.length > 0 && (
                  <div className="space-y-1.5">
                    {demoResult.result.flags.map((f, i) => (
                      <div
                        key={`${f.code}-${i}`}
                        className="text-xs bg-red-50 border border-red-200 rounded-md px-3 py-2 text-red-900"
                      >
                        {f.message}
                      </div>
                    ))}
                  </div>
                )}

                {/* Draft Preview */}
                <DraftPreviewCard
                  to={demoResult.result.safeReplyDraft.to}
                  subject={demoResult.result.safeReplyDraft.subject}
                  body={demoResult.result.safeReplyDraft.body}
                />
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
