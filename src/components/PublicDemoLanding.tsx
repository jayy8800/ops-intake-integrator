"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { ExtractionEngine } from "@/lib/ai-extractor";
import { PLAYBOOK_LIST, PLAYBOOKS } from "@/lib/playbooks";
import type { ExtractedFields, PlaybookId, VerifiedIntakeResult } from "@/lib/schemas";

interface Props {
  isSignedIn: boolean;
  userEmail: string | null;
  geminiConfigured: boolean;
  googleLiveReady: boolean;
}

function badgeClass(status: string): string {
  if (status === "READY_TO_SYNC") return "bg-emerald-50 text-emerald-800 border-emerald-200";
  if (status === "BLOCKED") return "bg-red-50 text-red-800 border-red-200";
  return "bg-amber-50 text-amber-800 border-amber-200";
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
    setError("");
    setDemoResult(null);
  }

  function loadSample(idx: number) {
    const s = currentPlaybook.samples[idx];
    setSubject(s.subject);
    setSenderHint(s.senderHint);
    setRawText(s.rawText);
    setCandidateOverride(s.candidateExtraction);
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

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#13243B]">
      {/* Top Bar */}
      <header className="bg-[#0F1E33] text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="font-semibold text-base tracking-tight">Ops Intake Integrator</span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-400/30">
              Live Interactive Demo
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {isSignedIn ? (
              <>
                <span className="text-slate-300 hidden sm:inline">{userEmail}</span>
                <Link
                  href="/dashboard"
                  className="bg-white text-[#0F1E33] hover:bg-slate-100 font-semibold px-3.5 py-2 rounded-lg transition"
                >
                  Open Private Workspace -&gt;
                </Link>
              </>
            ) : (
              <Link
                href="/login"
                className="bg-white text-[#0F1E33] hover:bg-slate-100 font-semibold px-3.5 py-2 rounded-lg transition"
              >
                Sign In to Workspace
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Hero */}
        <section className="space-y-4 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="bg-white border border-[#D9DEE7] text-[#334155] px-2.5 py-1 rounded-full">
              {geminiConfigured ? "AI Engine: Live Gemini Flash + Gate" : "AI Engine: Deterministic Gate"}
            </span>
            <span className="bg-white border border-[#D9DEE7] text-[#334155] px-2.5 py-1 rounded-full">
              {googleLiveReady ? "Direct Google Sheets + Gmail Drafts" : "Zero Auto-Send Architecture"}
            </span>
            <span className="bg-white border border-[#D9DEE7] text-[#334155] px-2.5 py-1 rounded-full">
              Postgres RLS + SHA-256 Webhooks
            </span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#0F1E33] leading-tight">
            Turn messy inbound emails and PDFs into verified tracker rows and safe Gmail drafts.
          </h1>
          <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
            Built for teams that do not trust blind AI automations. Every extracted price, email,
            and deadline is checked word-for-word against the raw message before touching Google
            Sheets or Gmail Drafts. Test it right here with zero login.
          </p>
        </section>

        {/* 4-Step Pipeline Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          {[
            {
              step: "01",
              title: "Capture Automatically",
              desc: "Reads labeled Gmail inbox emails, PDF quotes, or SHA-256 webhook forms.",
            },
            {
              step: "02",
              title: "AI + Deterministic Gate",
              desc: "Extracts structured fields, then blocks hallucinated prices or false approvals.",
            },
            {
              step: "03",
              title: "Zero-Duplicate Sync",
              desc: "Logs verified rows to Google Sheets (RAW mode) with idempotency protection.",
            },
            {
              step: "04",
              title: "Safe Threaded Drafts",
              desc: "Stages replies inside Gmail Drafts with [YOUR CHECKED] blanks. Never auto-sends.",
            },
          ].map((item) => (
            <div
              key={item.step}
              className="bg-white border border-[#D9DEE7] rounded-xl p-4 space-y-1"
            >
              <span className="text-[11px] font-bold text-[#64748B]">STEP {item.step}</span>
              <p className="font-semibold text-[#0F1E33]">{item.title}</p>
              <p className="text-[#64748B] leading-snug">{item.desc}</p>
            </div>
          ))}
        </section>

        {/* Playbook Selector */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Try the Live Verification Gate (No Signup)</h2>
              <p className="text-xs text-[#64748B]">
                Stateless sandbox: nothing typed here is saved to any database or external account.
              </p>
            </div>
            <div className="inline-flex flex-wrap bg-white border border-[#D9DEE7] rounded-xl p-1 gap-1">
              {PLAYBOOK_LIST.map((pb) => (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => switchPlaybook(pb.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    playbook === pb.id
                      ? "bg-[#0F1E33] text-white"
                      : "text-[#475569] hover:bg-[#F2F4F7]"
                  }`}
                >
                  {pb.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Sandbox Input */}
            <div className="lg:col-span-6 bg-white border border-[#D9DEE7] rounded-xl p-5 space-y-4">
              <div>
                <p className="text-sm font-semibold">{currentPlaybook.title}</p>
                <p className="text-xs text-[#64748B] mt-0.5">{currentPlaybook.subtitle}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                {currentPlaybook.samples.map((s, idx) => (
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

              <form onSubmit={handleRunSandbox} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Subject</label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setCandidateOverride(undefined);
                      }}
                      className="w-full text-xs border border-[#D9DEE7] rounded-lg px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Sender / Reply-To</label>
                    <input
                      type="text"
                      value={senderHint}
                      onChange={(e) => {
                        setSenderHint(e.target.value);
                        setCandidateOverride(undefined);
                      }}
                      placeholder="Name <email@domain.com>"
                      className="w-full text-xs border border-[#D9DEE7] rounded-lg px-2.5 py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Paste Any Real Inbound Email or Inquiry (&lt;= 3,000 chars)
                  </label>
                  <textarea
                    required
                    rows={5}
                    maxLength={3000}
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
                    Simulated hallucinated AI output attached ({candidateOverride.budgetAmount} +
                    false approval claim) so you can watch the deterministic gate catch and block
                    it.
                  </div>
                )}

                {error && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#0F1E33] hover:bg-[#1e3556] disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-lg transition cursor-pointer"
                >
                  {loading ? "Running Live Verification Gate..." : "Test Verification Gate Live"}
                </button>
              </form>
            </div>

            {/* Right: Sandbox Output */}
            <div className="lg:col-span-6 bg-white border border-[#D9DEE7] rounded-xl p-5 flex flex-col justify-between space-y-4">
              {!demoResult ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 border border-dashed border-[#D9DEE7] rounded-xl space-y-2">
                  <p className="text-sm font-semibold text-[#0F1E33]">
                    Watch the Verification Gate Catch Real Mistakes
                  </p>
                  <p className="text-xs text-[#64748B] max-w-sm">
                    Try <strong>Sample 2 (Trap)</strong> to see how a hallucinated rate or fake
                    approval gets blocked before polluting Google Sheets, or paste your own email on
                    the left.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${badgeClass(
                        demoResult.result.overallStatus
                      )}`}
                    >
                      {demoResult.result.overallStatus}
                    </span>
                    <span className="text-[11px] bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded">
                      {demoResult.extractionEngine === "gemini_flash"
                        ? `Gemini (${demoResult.modelUsed || "Flash"}) + Gate`
                        : demoResult.extractionEngine === "candidate_override"
                          ? "Simulated Hallucinated AI + Gate"
                          : "Deterministic Gate"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3.5 text-xs">
                    <div>
                      <span className="text-[#64748B] block text-[11px]">
                        {currentPlaybook.fieldLabels.company}
                      </span>
                      <strong>{demoResult.result.extracted.companyName || "Missing"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Contact</span>
                      <strong>{demoResult.result.extracted.senderName || "Missing"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Reply Email</span>
                      <strong className="break-all">
                        {demoResult.result.extracted.senderEmail || "Missing"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">
                        {currentPlaybook.fieldLabels.budget}
                      </span>
                      <strong>{demoResult.result.extracted.budgetAmount || "Not stated"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">
                        {currentPlaybook.fieldLabels.deadline}
                      </span>
                      <strong>{demoResult.result.extracted.deadlineDate || "Not stated"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Sheet Action</span>
                      <strong>
                        {demoResult.result.overallStatus === "BLOCKED"
                          ? "Hard-Skipped (Protected)"
                          : "Safe to Append (RAW)"}
                      </strong>
                    </div>
                  </div>

                  {demoResult.result.flags.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-red-800">
                        Flags Caught ({demoResult.result.flags.length}):
                      </p>
                      {demoResult.result.flags.map((f, i) => (
                        <div
                          key={`${f.code}-${i}`}
                          className="text-xs bg-red-50/70 border border-red-200 rounded-lg px-3 py-2"
                        >
                          <strong className="uppercase mr-1.5">[{f.severity}]</strong>
                          <code className="mr-1.5">{f.code}</code>
                          <span className="text-[#475569]">{f.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-[#0F1E33]">
                      Staged Gmail Draft Preview (Never Auto-Sent)
                    </p>
                    <p className="text-[#475569]">
                      To: {demoResult.result.safeReplyDraft.to || "[OMITTED - VERIFY EMAIL]"}
                    </p>
                    <p className="text-[#475569]">
                      Subject: {demoResult.result.safeReplyDraft.subject}
                    </p>
                    <pre className="whitespace-pre-wrap font-sans text-[#13243B] bg-white border border-[#E6EAF0] rounded p-2.5 mt-1.5">
                      {demoResult.result.safeReplyDraft.body}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
