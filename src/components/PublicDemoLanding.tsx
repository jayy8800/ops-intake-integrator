"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { ExtractionEngine } from "@/lib/ai-extractor";
import { PLAYBOOKS } from "@/lib/playbooks";
import type { ExtractedFields, VerifiedIntakeResult } from "@/lib/schemas";
import DraftPreviewCard from "./DraftPreviewCard";

interface Props {
  isSignedIn: boolean;
  userEmail: string | null;
  geminiConfigured: boolean;
  googleLiveReady: boolean;
}

const CREATOR_PLAYBOOK = PLAYBOOKS.creator_agency;

function statusBadge(status: string) {
  if (status === "READY_TO_SYNC") {
    return {
      label: "Verified",
      cls: "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]",
      summary: "Every extracted rate, email, and date matched the raw brand email.",
    };
  }
  if (status === "BLOCKED") {
    return {
      label: "Blocked · Hallucination",
      cls: "bg-[#2B1317] text-red-300 border-[#5B2129]",
      summary: "Unverified rate or approval claim stopped before touching Google Sheets.",
    };
  }
  return {
    label: "Needs Manager Check",
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    summary: "Missing rate or sender info flagged with explicit blanks in the draft.",
  };
}

export default function PublicDemoLanding({
  isSignedIn,
  geminiConfigured,
  googleLiveReady,
}: Props) {
  const [subject, setSubject] = useState(CREATOR_PLAYBOOK.samples[0].subject);
  const [senderHint, setSenderHint] = useState(CREATOR_PLAYBOOK.samples[0].senderHint);
  const [rawText, setRawText] = useState(CREATOR_PLAYBOOK.samples[0].rawText);
  const [candidateOverride, setCandidateOverride] = useState<ExtractedFields | undefined>(
    CREATOR_PLAYBOOK.samples[0].candidateExtraction
  );
  const [activeSampleIdx, setActiveSampleIdx] = useState<number | null>(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [demoResult, setDemoResult] = useState<{
    result: VerifiedIntakeResult;
    extractionEngine: ExtractionEngine;
    modelUsed: string | null;
  } | null>(null);

  function loadSample(idx: number) {
    const s = CREATOR_PLAYBOOK.samples[idx];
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
        playbook: "creator_agency",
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
        setError(data.error || "Verification check failed");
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

  const badge = demoResult ? statusBadge(demoResult.result.overallStatus) : null;

  return (
    <div className="min-h-screen bg-[#050608] text-zinc-100 relative overflow-x-clip">
      {/* HERO SECTION WITH BESPOKE NANO BANANA VOLUMETRIC SKYLIGHT BACKDROP */}
      <section className="relative pt-8 pb-20 sm:pt-10 sm:pb-24">
        {/* Background Volumetric Obsidian Studio Photography */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-top bg-no-repeat opacity-90"
          style={{ backgroundImage: "url('/obsidian-backdrop.jpg')" }}
        />
        {/* Subtle bottom fade into #050608 so section transition is seamless */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050608]/35 via-transparent to-[#050608]"
        />

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 flex flex-col items-center">
          {/* Centered Floating Frosted-Glass Capsule Navbar (Art Direction 1 v2) */}
          <header className="obsidian-capsule rounded-full pl-3.5 pr-2 py-1.5 flex items-center gap-5 sm:gap-8">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <span className="w-7 h-7 rounded-full bg-[#1F242D] border border-white/20 flex items-center justify-center">
                <svg className="w-3.5 h-3.5 text-zinc-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M6.5 14.5 14.5 6.5M9 17.5 17.5 9M5 10.5 10.5 5" strokeLinecap="round" />
                </svg>
              </span>
              <span className="text-xs font-semibold tracking-tight text-zinc-100 hidden sm:inline">
                Ops Intake
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium text-zinc-400">
              <a href="#sandbox" className="hover:text-zinc-100 transition">
                Live Sandbox
              </a>
              <a href="#why" className="hover:text-zinc-100 transition">
                Verification Gate
              </a>
              <a
                href="https://github.com/jayy8800/ops-intake-integrator"
                target="_blank"
                rel="noreferrer"
                className="hover:text-zinc-100 transition"
              >
                GitHub
              </a>
            </nav>

            {isSignedIn ? (
              <Link
                href="/dashboard"
                className="obsidian-btn-metallic text-xs font-medium text-zinc-100 px-4 py-1.5 rounded-full transition"
              >
                Open Workspace
              </Link>
            ) : (
              <Link
                href="/login"
                className="obsidian-btn-metallic text-xs font-medium text-zinc-100 px-4 py-1.5 rounded-full transition"
              >
                Sign in
              </Link>
            )}
          </header>

          {/* Editorial Metallic Headline + Glowing Emerald Italic Serif */}
          <div className="mt-12 sm:mt-14 text-center max-w-4xl space-y-5">
            <h1 className="text-4xl sm:text-6xl lg:text-[68px] font-semibold tracking-[-0.035em] leading-[1.06]">
              <span className="headline-metallic">Inbound brand deals, </span>
              <span className="font-serif italic font-normal text-[1.14em] tracking-normal verified-serif-glow">
                verified
              </span>
              <br />
              <span className="headline-metallic">before they touch your Sheet.</span>
            </h1>

            <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto leading-relaxed">
              Built for boutique creator and talent agencies on Google Workspace. Pulls brand deal
              emails from Gmail, verifies every rate, deliverable, and due date word-for-word, logs
              clean rows to your existing Google Sheet, and stages threaded Gmail Drafts with zero
              auto-sending.
            </p>
          </div>

          {/* SCULPTED LIQUID-GLASS 3-PANE LIVE SANDBOX WINDOW */}
          <div id="sandbox" className="mt-11 w-full obsidian-glass-window rounded-2xl overflow-hidden">
            {/* macOS Window Chrome */}
            <div className="h-11 px-4 bg-[#12151B]/95 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]/90" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]/90" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F]/90" />
              </div>
              <span className="text-xs font-medium text-zinc-400 truncate">
                Brand Deal Verification · Live Sandbox
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[10px] text-emerald-300 bg-[#0E2920] border border-[#1A4D3B] px-2.5 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {geminiConfigured ? "Gemini Flash + Gate" : "Deterministic Gate"}
              </span>
            </div>

            {/* Interactive 12-Column Obsidian Glass Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
              {/* Left 5 Cols: Pick Scenario + Raw Brand Email */}
              <div className="lg:col-span-5 flex flex-col">
                <div className="px-5 py-3 border-b border-white/[0.06] flex items-center justify-between">
                  <span className="font-mono text-[10px] font-medium tracking-wider uppercase text-zinc-500">
                    1. Incoming Brand Email
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {rawText.length}/3000
                  </span>
                </div>

                <div className="p-5 space-y-4 flex-1 flex flex-col">
                  {/* Sample Deal Selector */}
                  <div className="space-y-1.5">
                    {CREATOR_PLAYBOOK.samples.map((s, idx) => {
                      const active = activeSampleIdx === idx;
                      const isTrap = Boolean(s.candidateExtraction);
                      return (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => loadSample(idx)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg border transition flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? "bg-[#181C24] border-white/[0.16] text-white"
                              : "bg-transparent border-white/[0.06] text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                          }`}
                        >
                          <span className="text-xs font-medium truncate">{s.label}</span>
                          <span
                            className={`font-mono text-[10px] px-2 py-0.5 rounded border shrink-0 ${
                              idx === 0
                                ? "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]"
                                : isTrap
                                  ? "bg-[#2B1317] text-red-300 border-[#5B2129]"
                                  : "bg-white/[0.05] text-zinc-300 border-white/[0.10]"
                            }`}
                          >
                            {idx === 0 ? "$4,500" : isTrap ? "$12,000*" : "Missing"}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <form onSubmit={handleRunSandbox} className="space-y-3 flex-1 flex flex-col">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={subject}
                        onChange={(e) => {
                          setSubject(e.target.value);
                          setCandidateOverride(undefined);
                          setActiveSampleIdx(null);
                        }}
                        placeholder="Email subject"
                        className="w-full text-xs bg-white/[0.03] focus:bg-white/[0.05] border border-white/[0.09] focus:border-white/[0.22] rounded-lg px-3 py-2 text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={senderHint}
                        onChange={(e) => {
                          setSenderHint(e.target.value);
                          setCandidateOverride(undefined);
                          setActiveSampleIdx(null);
                        }}
                        placeholder="Brand contact email"
                        className="w-full text-xs bg-white/[0.03] focus:bg-white/[0.05] border border-white/[0.09] focus:border-white/[0.22] rounded-lg px-3 py-2 text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
                      />
                    </div>

                    <textarea
                      required
                      rows={5}
                      maxLength={3000}
                      value={rawText}
                      onChange={(e) => {
                        setRawText(e.target.value);
                        setCandidateOverride(undefined);
                        setActiveSampleIdx(null);
                      }}
                      className="w-full flex-1 text-xs leading-relaxed font-mono bg-white/[0.03] focus:bg-white/[0.05] border border-white/[0.09] focus:border-white/[0.22] rounded-lg px-3 py-2.5 text-zinc-200 focus:outline-none"
                    />

                    {candidateOverride && (
                      <div className="text-[11px] bg-[#2A1215] border border-[#6B242C] text-red-200 rounded-lg px-3 py-2">
                        Simulated AI hallucination attached ({candidateOverride.budgetAmount} +
                        premature approval) so you can watch the gate block it.
                      </div>
                    )}

                    {error && (
                      <div className="text-xs text-red-300 bg-[#2A1215] border border-[#6B242C] rounded-lg px-3 py-2">
                        {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full bg-white hover:bg-zinc-200 disabled:opacity-60 text-[#050608] text-xs font-semibold py-2.5 rounded-lg transition cursor-pointer"
                    >
                      {loading ? "Checking against raw email..." : "Verify Brand Deal & Stage Draft"}
                    </button>
                  </form>
                </div>
              </div>

              {/* Right 7 Cols: Verification Inspector + Staged Gmail Draft */}
              <div className="lg:col-span-7 flex flex-col">
                <div className="px-5 py-3 border-b border-white/[0.06] flex items-center justify-between">
                  <span className="font-mono text-[10px] font-medium tracking-wider uppercase text-zinc-500">
                    2. Verification Inspector &amp; Staged Draft
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    Stateless sandbox · Nothing saved
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between">
                  {!demoResult || !badge ? (
                    <div className="flex-1 flex flex-col justify-center space-y-5 py-4">
                      {/* Clean Pre-Run Preview matching Art Direction 1 v2 */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-zinc-100">
                            Ready to check any inbound brand deal
                          </span>
                          <span className="font-mono text-[10px] text-zinc-400 bg-white/[0.05] border border-white/[0.09] px-2 py-0.5 rounded">
                            Click Verify on left
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          Try the <strong>Clean Brand Deal</strong> (`$4,500 USD`), or select the{" "}
                          <strong>Hallucinated Rate Trap</strong> to watch an invented `$12,000`
                          offer get stopped before writing to Google Sheets.
                        </p>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-white/[0.07] text-xs">
                        {[
                          { ok: true, k: "Rate Grounding", d: "Matches every dollar figure directly against raw email text" },
                          { ok: true, k: "Sender Email", d: "Verifies reply address before staging a Gmail Draft" },
                          { ok: true, k: "Approval Guard", d: "Blocks AI from claiming a deal is approved when still under review" },
                          { ok: true, k: "Sheet Safety", d: "Hard-skips Google Sheets on blocked runs; writes RAW values only" },
                        ].map((row) => (
                          <div key={row.k} className="flex items-center gap-3">
                            <span className="text-emerald-400 font-mono text-xs shrink-0">✓</span>
                            <span className="text-zinc-200 font-medium w-28 shrink-0">{row.k}</span>
                            <span className="text-zinc-600 font-mono text-[11px] hidden sm:inline">
                              -&gt;
                            </span>
                            <span className="text-zinc-400 truncate">{row.d}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Verdict Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-zinc-100 truncate">
                          {demoResult.result.extracted.companyName || subject || "Inbound Deal"}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-zinc-500">
                            {demoResult.extractionEngine === "gemini_flash"
                              ? demoResult.modelUsed || "gemini-flash"
                              : demoResult.extractionEngine === "candidate_override"
                                ? "hallucination-test"
                                : "deterministic"}
                          </span>
                          <span
                            className={`text-[11px] font-medium px-2.5 py-0.5 rounded-md border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                      </div>

                      {/* Alert Banner when Blocked or Needs Check */}
                      {demoResult.result.overallStatus === "BLOCKED" && (
                        <div className="rounded-lg bg-[#2A1215] border border-[#6B242C] px-3.5 py-2.5 text-xs text-red-200">
                          {demoResult.result.flags[0]?.message || badge.summary}
                        </div>
                      )}

                      {/* Borderless Signal Checklist (Exact Art Direction 1 v2 Style) */}
                      <div className="space-y-2.5 py-2 border-y border-white/[0.07] text-xs">
                        {[
                          {
                            k: "Brand / Agency",
                            v: demoResult.result.extracted.companyName,
                            flagged: demoResult.result.flags.some((f) => f.field === "companyName"),
                          },
                          {
                            k: "Gross Offer",
                            v: demoResult.result.extracted.budgetAmount,
                            flagged: demoResult.result.flags.some((f) => f.field === "budgetAmount"),
                          },
                          {
                            k: "Sender Email",
                            v: demoResult.result.extracted.senderEmail,
                            flagged: demoResult.result.flags.some((f) => f.field === "senderEmail"),
                          },
                          {
                            k: "Launch Date",
                            v: demoResult.result.extracted.deadlineDate,
                            flagged: demoResult.result.flags.some((f) => f.field === "deadlineDate"),
                          },
                          {
                            k: "Google Sheet Gate",
                            v:
                              demoResult.result.overallStatus === "BLOCKED"
                                ? "Hard-skipped (SKIPPED_BLOCKED)"
                                : "Verified · Ready for RAW row append",
                            flagged: demoResult.result.overallStatus === "BLOCKED",
                          },
                        ].map((row) => (
                          <div key={row.k} className="flex items-center gap-3">
                            <span
                              className={`font-mono text-xs shrink-0 ${
                                row.flagged
                                  ? "text-red-400"
                                  : row.v
                                    ? "text-emerald-400"
                                    : "text-amber-400"
                              }`}
                            >
                              {row.flagged ? "✕" : row.v ? "✓" : "!"}
                            </span>
                            <span className="text-zinc-200 font-medium w-32 shrink-0">{row.k}</span>
                            <span className="text-zinc-600 font-mono text-[11px] hidden sm:inline">
                              -&gt;
                            </span>
                            <span
                              className={`truncate font-mono text-[12px] ${
                                row.flagged
                                  ? "text-red-300"
                                  : row.v
                                    ? "text-zinc-300"
                                    : "text-zinc-500"
                              }`}
                            >
                              {row.v || "Not stated in email"}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Staged Gmail Draft */}
                      <DraftPreviewCard
                        to={demoResult.result.safeReplyDraft.to}
                        subject={demoResult.result.safeReplyDraft.subject}
                        body={demoResult.result.safeReplyDraft.body}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ASYMMETRIC DARK BENTO SECTION */}
      <section id="why" className="max-w-6xl mx-auto px-4 sm:px-6 py-20 space-y-10 border-t border-white/[0.07]">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-400">
            Why boutique agencies switch
          </p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-zinc-100">
            Keep your Gmail and Google Sheet. Drop the copy-paste risk.
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Built for 10 to 80 creator rosters that outgrew manual spreadsheets but do not want a
            heavy CRM migration or a 5% commission tax on organic brand deals.
          </p>
        </div>

        {/* Bento Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-white/[0.09] bg-[#0D0F13] p-6 space-y-4">
            <h3 className="text-lg font-semibold text-zinc-100 tracking-tight">
              Stops invented rates before they hit your tracker
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Generic Zapier prompts quietly log hallucinated budgets or mark unapproved deals as
              confirmed. Our deterministic gate cross-checks every extracted dollar amount, email,
              and deadline directly against the original thread and hard-skips Google Sheets if
              anything is fabricated.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3.5 text-xs space-y-1.5">
                <span className="font-mono text-[10px] uppercase text-zinc-500">Raw Email</span>
                <p className="text-zinc-300 leading-relaxed">
                  &ldquo;Q1 budgets are still under review so nothing is approved or locked in
                  yet.&rdquo;
                </p>
              </div>
              <div className="rounded-xl bg-[#2A1215]/90 border border-[#6B242C] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase text-red-300">AI Proposed</span>
                  <span className="font-mono text-[10px] bg-red-500/20 text-red-200 px-1.5 py-0.5 rounded">
                    BLOCKED
                  </span>
                </div>
                <p className="font-mono text-sm font-semibold text-red-200">$12,000 Approved</p>
                <p className="text-[11px] text-red-300/90">Not in source · Sheet write skipped.</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-white/[0.09] bg-[#0D0F13] p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-zinc-100 tracking-tight">
                Threaded drafts, never auto-sent
              </h3>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Talent managers protect creator voice and rate negotiation leverage. Every reply
                lands inside Gmail Drafts with clear human blanks so nothing leaves your inbox
                without a real click.
              </p>
            </div>
            <div className="rounded-xl bg-[#12161F] border border-white/[0.09] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-zinc-300">Gmail Draft · Threaded</span>
                <span className="font-mono text-[10px] text-emerald-300 bg-[#0E2920] border border-[#1A4D3B] px-2 py-0.5 rounded-full">
                  Auto-send OFF
                </span>
              </div>
              <p className="text-zinc-400 leading-relaxed">
                Logged your Q1 brief ($4,500 USD, target Dec 22). Ready to review deliverables at{" "}
                <span className="font-mono text-amber-300 bg-amber-500/15 px-1 rounded">
                  [YOUR TIME 1]
                </span>
                .
              </p>
            </div>
          </div>
        </div>

        {/* Bento Row 2 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              eyebrow: "GOOGLE WORKSPACE NATIVE",
              title: "No CRM migration",
              body: googleLiveReady
                ? "Watches your existing Gmail deal labels and logs verified rows cleanly to your current Google Sheet."
                : "Drops straight into your existing Gmail labels and Google Sheet without retraining your team.",
            },
            {
              eyebrow: "ZERO DUPLICATES",
              title: "Built for messy reply chains",
              body: "SHA-256 idempotency prevents duplicate rows and double Gmail drafts across multi-round brand negotiations.",
            },
            {
              eyebrow: "CONCIERGE DEPLOYED",
              title: "Flat fee, 0% commission",
              body: "Deployed and tuned for your roster in days with private workspace isolation and zero percentage cut on deals.",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-2xl border border-white/[0.09] bg-[#0D0F13] p-5 space-y-2.5"
            >
              <span className="font-mono text-[10px] tracking-widest text-zinc-500">
                {card.eyebrow}
              </span>
              <h3 className="text-base font-semibold text-zinc-100">{card.title}</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">{card.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CLOSING PILOT FOOTER */}
      <footer className="border-t border-white/[0.07] bg-[#07090D]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center space-y-5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-400">
            Design Partner Pilots · Google Workspace Agencies
          </p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-zinc-100">
            Stop digging through Gmail to update your deal tracker.
          </h2>
          <p className="text-sm text-zinc-400 max-w-xl mx-auto">
            Test a live brand deal in the sandbox above, or sign into the workspace to watch live
            Gmail label capture, Google Sheets sync, and threaded draft staging end-to-end.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="#sandbox"
              className="bg-white hover:bg-zinc-200 text-[#050608] text-xs font-semibold px-5 py-2.5 rounded-lg transition"
            >
              Test in Live Sandbox
            </a>
            <Link
              href={isSignedIn ? "/dashboard" : "/login"}
              className="obsidian-btn-metallic text-xs font-medium text-zinc-100 px-5 py-2.5 rounded-lg transition"
            >
              {isSignedIn ? "Open Live Workspace" : "Workspace Sign In"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
