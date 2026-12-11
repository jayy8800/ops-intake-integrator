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

interface ShowcaseDeal {
  id: string;
  brand: string;
  dealId: string;
  creator: string;
  gross: string;
  agencyCut: string;
  creatorNet: string;
  deliverables: string;
  usage: string;
  paymentTerms: string;
  deadline: string;
  senderEmail: string;
  subject: string;
  status: "VERIFIED" | "BLOCKED_HALLUCINATION" | "BLOCKED_CONFLICT";
  badgeLabel: string;
  alertText: string | null;
  checks: Array<{
    state: "pass" | "fail" | "warn";
    label: string;
    detail: string;
  }>;
  syncTargetSummary: string;
  draftTo: string;
  draftSubject: string;
  draftBody: string;
}

const SHOWCASE_DEALS: ShowcaseDeal[] = [
  {
    id: "vortex",
    brand: "Vortex Media Group",
    dealId: "#8492",
    creator: "Maya Chen · Roster #04",
    gross: "$12,000*",
    agencyCut: "Blocked",
    creatorNet: "Blocked",
    deliverables: "Not locked in source",
    usage: "Not stated",
    paymentTerms: "TBD",
    deadline: "Next week (call only)",
    senderEmail: "jordan@vortexmedia.co",
    subject: "Q1 Creator Partnership Idea",
    status: "BLOCKED_HALLUCINATION",
    badgeLabel: "Blocked",
    alertText:
      "Blocked: Unverified rate ($12,000) and premature approval claim stopped before Airtable & Sheets sync.",
    checks: [
      { state: "pass", label: "Sender Email", detail: "jordan@vortexmedia.co · Matched in header" },
      { state: "fail", label: "Rate Grounding", detail: "Proposed $12,000 not found anywhere in raw email" },
      { state: "fail", label: "Approval Guard", detail: "Email says budgets under review; approval claim blocked" },
      { state: "warn", label: "CRM / Airtable Gate", detail: "Hard-skipped write (SKIPPED_BLOCKED)" },
    ],
    syncTargetSummary: "Airtable & Sheets skipped · Alert posted to Slack #deals-pipeline",
    draftTo: "jordan@vortexmedia.co",
    draftSubject: "Re: Q1 Creator Partnership Idea",
    draftBody:
      "Hi Jordan,\n\nThanks for reaching out from Vortex Media Group about partnering with our roster.\n\nBefore we lock in next steps, let us confirm:\n- Gross rate & deliverables scope: [YOUR CHECKED RATE]\n- Target launch timeline: [YOUR CHECKED TIMELINE]\n\nHappy to jump on a quick call at [YOUR TIME 1].\n\nBest,\n[YOUR NAME]",
  },
  {
    id: "lumina",
    brand: "Lumina Skin Co.",
    dealId: "#8493",
    creator: "Maya Chen · Roster #04",
    gross: "$4,500",
    agencyCut: "$900 (20%)",
    creatorNet: "$3,600",
    deliverables: "1 YouTube Integration + 2 IG Stories",
    usage: "60-day paid usage",
    paymentTerms: "Net 30",
    deadline: "2026-12-22",
    senderEmail: "maya@luminaskin.co",
    subject: "Q1 Campaign Brief - 1 YouTube + 2 IG Stories",
    status: "VERIFIED",
    badgeLabel: "Verified",
    alertText: null,
    checks: [
      { state: "pass", label: "Rate & Split", detail: "$4,500 USD matched · Agency 20% ($900) / Creator ($3,600)" },
      { state: "pass", label: "Deliverables", detail: "1 dedicated YouTube integration + 2 IG Stories · Net 30" },
      { state: "pass", label: "Usage & Exclusivity", detail: "60-day paid usage · No active category overlap" },
      { state: "pass", label: "Sync Destinations", detail: "Synced to Airtable, Google Sheets & Slack #deals-pipeline" },
    ],
    syncTargetSummary: "Synced to Airtable & Sheets (Row #14) · Threaded Draft Ready",
    draftTo: "maya@luminaskin.co",
    draftSubject: "Re: Q1 Campaign Brief - 1 YouTube + 2 IG Stories",
    draftBody:
      "Hi Maya,\n\nThanks for reaching out from Lumina Skin Co. about partnering with our roster.\n\nWe logged your brief for 1 dedicated YouTube integration + 2 IG Stories at $4,500 USD (60-day paid usage, Net 30) targeting 2026-12-22.\n\nHappy to confirm creator availability and final terms at [YOUR TIME 1].\n\nBest,\n[YOUR NAME]",
  },
  {
    id: "glow",
    brand: "Glow Botanics",
    dealId: "#8494",
    creator: "Maya Chen · Roster #04",
    gross: "$6,500",
    agencyCut: "$1,300 (20%)",
    creatorNet: "$5,200",
    deliverables: "2 TikTok Videos + 1 IG Reel",
    usage: "Perpetual usage + AI likeness",
    paymentTerms: "Net 60",
    deadline: "2027-01-10",
    senderEmail: "chloe@glowbotanics.co",
    subject: "Q1 Serum Launch - 2 TikToks + 1 IG Reel",
    status: "BLOCKED_CONFLICT",
    badgeLabel: "Conflict",
    alertText:
      "Exclusivity Conflict: Overlaps active Skincare lockout with Lumina Skin Co. (until 2027-01-31).",
    checks: [
      { state: "pass", label: "Rate & Split", detail: "$6,500 USD matched · Agency 20% ($1,300) · Net 60" },
      { state: "fail", label: "Exclusivity Conflict", detail: "30-day skincare exclusivity overlaps Lumina Skin Co." },
      { state: "warn", label: "Usage Scope Risk", detail: "Perpetual paid usage requested without buyout fee" },
      { state: "warn", label: "AI Likeness Clause", detail: "AI likeness / training rights detected in brief" },
    ],
    syncTargetSummary: "Blocked before CRM sync · Manager review flag sent to Slack",
    draftTo: "chloe@glowbotanics.co",
    draftSubject: "Re: Q1 Serum Launch - 2 TikToks + 1 IG Reel",
    draftBody:
      "Hi Chloe,\n\nThanks for reaching out from Glow Botanics about partnering with our roster.\n\nBefore we lock in next steps, let us confirm:\n- Category exclusivity window: [CONFIRM ALTERNATE CREATOR OR WINDOW]\n- Usage rights & AI likeness terms: [YOUR CHECKED USAGE BUYOUT]\n\nBest,\n[YOUR NAME]",
  },
];

const CREATOR_PLAYBOOK = PLAYBOOKS.creator_agency;

export default function PublicDemoLanding({ isSignedIn }: Props) {
  const [selectedDealId, setSelectedDealId] = useState<string>("vortex");
  const [mode, setMode] = useState<"showcase" | "live_tester">("showcase");

  // Live Custom Email Tester state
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
  } | null>(null);

  const activeDeal = SHOWCASE_DEALS.find((d) => d.id === selectedDealId) || SHOWCASE_DEALS[0];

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
      if (candidateOverride) payload.candidateExtraction = candidateOverride;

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
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#050608] text-zinc-100 relative overflow-x-clip">
      {/* HERO SECTION WITH VOLUMETRIC SKYLIGHT OBSIDIAN BACKDROP */}
      <section className="relative pt-8 pb-20 sm:pt-10 sm:pb-28">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-top bg-no-repeat opacity-95"
          style={{ backgroundImage: "url('/obsidian-backdrop.jpg')" }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050608]/25 via-transparent to-[#050608]"
        />

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 flex flex-col items-center">
          {/* Centered Floating Frosted-Glass Capsule Navbar */}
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
              <a href="#product" className="hover:text-zinc-100 transition">
                Product
              </a>
              <a href="#guardrails" className="hover:text-zinc-100 transition">
                Guardrails
              </a>
              <a href="#stack" className="hover:text-zinc-100 transition">
                Integrations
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

          {/* Reflective Metallic Display Headline */}
          <div className="mt-12 sm:mt-14 text-center max-w-4xl space-y-4">
            <h1 className="text-4xl sm:text-6xl lg:text-[68px] font-semibold tracking-[-0.035em] leading-[1.06]">
              <span className="headline-metallic">Inbound brand deals, </span>
              <span className="font-serif italic font-normal text-[1.14em] tracking-normal verified-serif-glow">
                verified
              </span>
              <br />
              <span className="headline-metallic">before they touch your CRM.</span>
            </h1>

            <p className="text-sm sm:text-[17px] text-zinc-400 max-w-2xl mx-auto leading-relaxed">
              Source-verified deal intake, exclusivity conflict blocking, and threaded Gmail drafts
              for creator and UGC agencies running on Airtable, Slack, and Google Workspace.
            </p>
          </div>

          {/* SCULPTED LIQUID-GLASS 3-PANE PRODUCT STAGE (Matches Figma Art Direction 1 v2) */}
          <div id="product" className="mt-10 w-full obsidian-glass-window rounded-2xl overflow-hidden">
            {/* Window Top Bar */}
            <div className="h-11 px-4 bg-[#12151B]/95 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]/90" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]/90" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F]/90" />
              </div>

              <span className="text-xs font-medium text-zinc-400 truncate hidden sm:inline">
                Deal Verification Engine · Production
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode("showcase")}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-md transition cursor-pointer ${
                    mode === "showcase"
                      ? "bg-[#1F2430] text-white border border-white/[0.14]"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Interactive Preview
                </button>
                <button
                  type="button"
                  onClick={() => setMode("live_tester")}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-md transition cursor-pointer ${
                    mode === "live_tester"
                      ? "bg-white text-[#050608] font-semibold"
                      : "bg-[#0E2920] text-emerald-300 border border-[#1A4D3B] hover:bg-[#14392C]"
                  }`}
                >
                  + Test Your Own Email
                </button>
              </div>
            </div>

            {/* MODE 1: LIVE CLICKABLE 3-PANE SHOWCASE (Zero empty state, zero form clutter) */}
            {mode === "showcase" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
                {/* Pane 1: Incoming Deals */}
                <div className="lg:col-span-3 flex flex-col">
                  <div className="px-4 py-3 border-b border-white/[0.06]">
                    <span className="font-mono text-[10px] tracking-widest uppercase text-zinc-500">
                      Incoming Deals
                    </span>
                  </div>
                  <div className="p-3 space-y-1.5 flex-1">
                    {SHOWCASE_DEALS.map((deal) => {
                      const active = deal.id === activeDeal.id;
                      const badgeCls =
                        deal.status === "VERIFIED"
                          ? "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]"
                          : deal.status === "BLOCKED_HALLUCINATION"
                            ? "bg-[#2B1317] text-red-300 border-[#5B2129]"
                            : "bg-amber-500/15 text-amber-300 border-amber-500/30";
                      return (
                        <button
                          key={deal.id}
                          type="button"
                          onClick={() => setSelectedDealId(deal.id)}
                          className={`w-full text-left px-3 py-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? "bg-[#181C24] border-white/[0.15]"
                              : "bg-transparent border-transparent hover:bg-white/[0.03]"
                          }`}
                        >
                          <div className="min-w-0">
                            <p
                              className={`text-[13px] truncate ${
                                active ? "font-semibold text-white" : "font-medium text-zinc-300"
                              }`}
                            >
                              {deal.brand}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
                              {deal.gross}
                            </p>
                          </div>
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-md border shrink-0 ${badgeCls}`}
                          >
                            {deal.badgeLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="px-4 py-3 border-t border-white/[0.06] text-[11px] text-zinc-500">
                    Click any deal to inspect live checks
                  </div>
                </div>

                {/* Pane 2: Verification Inspector */}
                <div className="lg:col-span-5 flex flex-col">
                  <div className="px-5 py-3 border-b border-white/[0.06] flex items-center justify-between">
                    <span className="font-mono text-[10px] tracking-widest uppercase text-zinc-500">
                      Verification Inspector
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {activeDeal.creator}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-[15px] font-semibold text-zinc-100 tracking-tight">
                          {activeDeal.brand} · Deal {activeDeal.dealId}
                        </h2>
                        <span className="font-mono text-[11px] text-zinc-400">
                          {activeDeal.paymentTerms}
                        </span>
                      </div>

                      {activeDeal.alertText && (
                        <div className="rounded-lg bg-[#2A1215] border border-[#6B242C] px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2.5">
                          <svg
                            className="w-4 h-4 text-red-400 shrink-0 mt-0.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                            <path d="M12 9v4M12 17h.01" strokeLinecap="round" />
                          </svg>
                          <span className="leading-relaxed">{activeDeal.alertText}</span>
                        </div>
                      )}

                      {/* Borderless Signal Rows (Art Direction 1 v2) */}
                      <div className="space-y-3 pt-1 text-xs">
                        {activeDeal.checks.map((c) => (
                          <div key={c.label} className="flex items-start gap-3">
                            <span
                              className={`font-mono text-xs shrink-0 mt-0.5 ${
                                c.state === "pass"
                                  ? "text-emerald-400"
                                  : c.state === "fail"
                                    ? "text-red-400"
                                    : "text-amber-400"
                              }`}
                            >
                              {c.state === "pass" ? "✓" : c.state === "fail" ? "✕" : "!"}
                            </span>
                            <span className="text-zinc-200 font-medium w-32 shrink-0">
                              {c.label}
                            </span>
                            <span className="text-zinc-600 font-mono text-[11px] hidden sm:inline">
                              -&gt;
                            </span>
                            <span className="text-zinc-400 leading-snug">{c.detail}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bottom Summary Strip */}
                    <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold text-zinc-200">
                          Agency 20% Cut:{" "}
                          <span className="font-mono text-emerald-300">{activeDeal.agencyCut}</span>
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {activeDeal.syncTargetSummary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMode("live_tester")}
                        className="text-[11px] font-medium text-emerald-300 hover:text-emerald-200 cursor-pointer"
                      >
                        Run on your own email -&gt;
                      </button>
                    </div>
                  </div>
                </div>

                {/* Pane 3: Staged Gmail Draft */}
                <div className="lg:col-span-4 flex flex-col">
                  <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
                    <span className="font-mono text-[10px] tracking-widest uppercase text-zinc-500">
                      Staged Gmail Draft
                    </span>
                    <span className="font-mono text-[10px] text-emerald-400">Never auto-sent</span>
                  </div>

                  <div className="px-4 py-2.5 border-b border-white/[0.06] text-xs flex items-center gap-2">
                    <span className="text-zinc-500">To:</span>
                    <span className="font-mono text-zinc-300 truncate">{activeDeal.draftTo}</span>
                  </div>
                  <div className="px-4 py-2.5 border-b border-white/[0.06] text-xs flex items-center gap-2">
                    <span className="text-zinc-500">Subject:</span>
                    <span className="text-zinc-300 truncate">{activeDeal.draftSubject}</span>
                  </div>

                  <div className="p-4 flex-1 text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap">
                    {activeDeal.draftBody.split(/(\[[A-Z0-9\s/]+\])/g).map((part, idx) =>
                      /^\[[A-Z0-9\s/]+\]$/.test(part) ? (
                        <span
                          key={idx}
                          className="inline-block bg-amber-500/15 text-amber-300 border border-amber-400/30 font-mono text-[10px] px-1.5 py-0.5 rounded mx-0.5"
                        >
                          {part}
                        </span>
                      ) : (
                        <React.Fragment key={idx}>{part}</React.Fragment>
                      )
                    )}
                  </div>

                  <div className="px-4 pb-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMode("live_tester")}
                      className="flex-1 obsidian-btn-metallic text-[11px] font-medium text-zinc-100 py-2 rounded-lg transition cursor-pointer"
                    >
                      Test Live With Your Email
                    </button>
                    <Link
                      href={isSignedIn ? "/dashboard" : "/login"}
                      className="text-[11px] font-medium text-zinc-400 hover:text-white border border-white/[0.10] px-3 py-2 rounded-lg transition"
                    >
                      Workspace
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* MODE 2: ON-DEMAND LIVE EMAIL VERIFIER (Cleanly tucked behind toggle!) */}
            {mode === "live_tester" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
                <div className="lg:col-span-5 p-5 space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {CREATOR_PLAYBOOK.samples.map((s, idx) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => loadSample(idx)}
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-md border transition cursor-pointer ${
                          activeSampleIdx === idx
                            ? "bg-white text-[#050608] border-white"
                            : "bg-white/[0.04] text-zinc-300 border-white/[0.10] hover:bg-white/[0.08]"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleRunSandbox} className="space-y-3">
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
                        className="w-full text-xs bg-white/[0.03] border border-white/[0.10] rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-white/[0.24]"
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
                        className="w-full text-xs bg-white/[0.03] border border-white/[0.10] rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-white/[0.24]"
                      />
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
                      className="w-full text-xs leading-relaxed font-mono bg-white/[0.03] border border-white/[0.10] rounded-lg px-3 py-2.5 text-zinc-200 focus:outline-none focus:border-white/[0.24]"
                    />

                    {candidateOverride && (
                      <div className="text-[11px] bg-[#2A1215] border border-[#6B242C] text-red-200 rounded-lg px-3 py-2">
                        Simulated bad AI output ({candidateOverride.budgetAmount} + premature
                        approval) attached to test the block gate.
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
                      {loading ? "Running verification checks..." : "Run Live Verification Check"}
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-7 p-5 flex flex-col justify-center">
                  {!demoResult ? (
                    <div className="text-center py-10 space-y-2">
                      <p className="text-sm font-semibold text-zinc-200">
                        Paste any brand deal email and run the live check
                      </p>
                      <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
                        Tests real rate grounding, automatic 20% commission split, deliverables
                        extraction, exclusivity conflict detection, and AI-likeness clause alerts.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-zinc-100">
                          {demoResult.result.extracted.companyName || subject}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2.5 py-0.5 rounded-md border ${
                            demoResult.result.overallStatus === "READY_TO_SYNC"
                              ? "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]"
                              : demoResult.result.overallStatus === "BLOCKED"
                                ? "bg-[#2B1317] text-red-300 border-[#5B2129]"
                                : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {demoResult.result.overallStatus === "READY_TO_SYNC"
                            ? "Verified"
                            : demoResult.result.overallStatus === "BLOCKED"
                              ? "Blocked"
                              : "Needs Check"}
                        </span>
                      </div>

                      {demoResult.result.flags.length > 0 && (
                        <div className="space-y-1.5">
                          {demoResult.result.flags.map((f, i) => (
                            <div
                              key={`${f.code}-${i}`}
                              className={`text-xs rounded-lg px-3 py-2 border ${
                                f.severity === "block"
                                  ? "bg-[#2A1215] border-[#6B242C] text-red-200"
                                  : "bg-amber-500/10 border-amber-500/25 text-amber-200"
                              }`}
                            >
                              {f.message}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2 py-2 border-y border-white/[0.07] text-xs">
                        {[
                          {
                            k: "Offer & 20% Split",
                            v: demoResult.result.extracted.budgetAmount
                              ? `${demoResult.result.extracted.budgetAmount}${
                                  demoResult.result.extracted.creatorTerms?.agencyCutFormatted
                                    ? ` (Agency ${demoResult.result.extracted.creatorTerms.agencyCutFormatted} / Creator ${demoResult.result.extracted.creatorTerms.creatorNetFormatted})`
                                    : ""
                                }`
                              : null,
                            bad: demoResult.result.flags.some((f) => f.field === "budgetAmount"),
                          },
                          {
                            k: "Deliverables",
                            v: demoResult.result.extracted.creatorTerms?.deliverables || null,
                            bad: false,
                          },
                          {
                            k: "Usage & Terms",
                            v:
                              [
                                demoResult.result.extracted.creatorTerms?.usageRights,
                                demoResult.result.extracted.creatorTerms?.paymentTerms,
                              ]
                                .filter(Boolean)
                                .join(" · ") || null,
                            bad: demoResult.result.flags.some((f) => f.field === "usageRights"),
                          },
                          {
                            k: "Exclusivity Check",
                            v:
                              demoResult.result.extracted.creatorTerms?.exclusivityConflict ||
                              "Clear (no active roster overlap)",
                            bad: Boolean(
                              demoResult.result.extracted.creatorTerms?.exclusivityConflict
                            ),
                          },
                        ].map((r) => (
                          <div key={r.k} className="flex items-start gap-3">
                            <span
                              className={`font-mono text-xs shrink-0 ${
                                r.bad ? "text-red-400" : r.v ? "text-emerald-400" : "text-zinc-500"
                              }`}
                            >
                              {r.bad ? "✕" : r.v ? "✓" : "·"}
                            </span>
                            <span className="text-zinc-300 font-medium w-32 shrink-0">{r.k}</span>
                            <span className="text-zinc-400 font-mono text-[11px]">
                              {r.v || "Not stated"}
                            </span>
                          </div>
                        ))}
                      </div>

                      <DraftPreviewCard
                        to={demoResult.result.safeReplyDraft.to}
                        subject={demoResult.result.safeReplyDraft.subject}
                        body={demoResult.result.safeReplyDraft.body}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ASYMMETRIC DARK BENTO SECTION */}
      <section id="guardrails" className="max-w-6xl mx-auto px-4 sm:px-6 py-20 space-y-10 border-t border-white/[0.07]">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-400">
            Built for high-volume creator &amp; UGC agencies
          </p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-zinc-100">
            Guardrails generic AI wrappers cannot promise.
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Whether your roster runs on Airtable, Slack, Notion, HubSpot, or Google Sheets, every
            deal passes deterministic verification before anything is logged.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-white/[0.09] bg-[#0D0F13] p-6 space-y-4">
            <h3 className="text-lg font-semibold text-zinc-100 tracking-tight">
              Blocks exclusivity clashes, scope creep &amp; invented rates
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Cross-checks every dollar amount, usage-rights clause, and exclusivity window directly
              against the raw brief and your roster&apos;s active commitments. Catches perpetual
              usage traps, AI-likeness clauses, and overlapping skincare/beverage lockouts before
              your team commits.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-[#2A1215]/85 border border-[#6B242C] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase text-red-300">
                    Exclusivity Clash
                  </span>
                  <span className="font-mono text-[10px] bg-red-500/20 text-red-200 px-1.5 py-0.5 rounded">
                    BLOCKED
                  </span>
                </div>
                <p className="font-medium text-red-100">Glow Botanics · 30d Skincare</p>
                <p className="text-[11px] text-red-300/90">
                  Overlaps active Lumina Skin Co. lockout until 2027-01-31.
                </p>
              </div>
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase text-amber-300">
                    Contract Risk
                  </span>
                  <span className="font-mono text-[10px] bg-amber-500/20 text-amber-200 px-1.5 py-0.5 rounded">
                    FLAGGED
                  </span>
                </div>
                <p className="font-medium text-amber-100">Perpetual + AI Likeness</p>
                <p className="text-[11px] text-amber-300/90">
                  Inserted buyout warning into staged Gmail Draft.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-white/[0.09] bg-[#0D0F13] p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-zinc-100 tracking-tight">
                Automatic 20% commission split &amp; draft-only replies
              </h3>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Calculates agency cut vs. creator payout instantly and queues threaded Gmail Drafts
                with explicit manager blanks so nothing leaves your inbox without approval.
              </p>
            </div>
            <div className="rounded-xl bg-[#12161F] border border-white/[0.09] p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Gross Brand Offer</span>
                <span className="font-mono font-semibold text-zinc-100">$4,500 USD</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Agency Commission (20%)</span>
                <span className="font-mono font-semibold text-emerald-400">$900</span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
                <span className="text-zinc-400">Creator Net Payout</span>
                <span className="font-mono text-zinc-200">$3,600 · Net 30</span>
              </div>
            </div>
          </div>
        </div>

        {/* Stack Row */}
        <div id="stack" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              eyebrow: "FITS YOUR EXISTING STACK",
              title: "Airtable, Sheets & Slack",
              body: "Logs verified deals straight into Airtable bases or Google Sheets and alerts your team in Slack #deals-pipeline without forcing a CRM switch.",
            },
            {
              eyebrow: "DUPLICATE-PROOF",
              title: "Built for multi-round threads",
              body: "SHA-256 idempotency stops duplicate rows and double Gmail drafts as brand negotiations bounce back and forth across weeks.",
            },
            {
              eyebrow: "PRIVATE DEPLOYMENT",
              title: "Flat fee, 0% commission cut",
              body: "Isolated per-agency workspace with row-level database security and zero percentage cut on your organic brand deals.",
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

      {/* CLOSING CTA */}
      <footer className="border-t border-white/[0.07] bg-[#07090D]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center space-y-5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-400">
            Concierge Agency Deployments · 10 to 100+ Creators
          </p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-zinc-100">
            Zero copy-paste. Zero missed exclusivity clashes.
          </h2>
          <p className="text-sm text-zinc-400 max-w-xl mx-auto">
            Click any deal above, test your own real brand email live, or open the private
            workspace to inspect live Gmail label capture and audit logs.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setMode("live_tester");
                window.scrollTo({ top: 360, behavior: "smooth" });
              }}
              className="bg-white hover:bg-zinc-200 text-[#050608] text-xs font-semibold px-5 py-2.5 rounded-lg transition cursor-pointer"
            >
              Test Your Own Brand Email
            </button>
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
