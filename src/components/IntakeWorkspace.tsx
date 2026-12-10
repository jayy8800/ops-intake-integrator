"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ExtractionEngine } from "@/lib/ai-extractor";
import { PLAYBOOK_LIST, PLAYBOOKS } from "@/lib/playbooks";
import type { PersistedIntakeRun, WorkspaceRecord } from "@/lib/persistence";
import type {
  ExtractedFields,
  PlaybookId,
  SourceChannelSchema,
  VerifiedIntakeResult,
} from "@/lib/schemas";
import type { WebhookKeyRecord } from "@/lib/webhook-keys";
import type { z } from "zod";

type SourceChannel = z.infer<typeof SourceChannelSchema>;
type ActiveTab = "submit" | "audit";
type StatusFilter = "ALL" | "READY_TO_SYNC" | "NEEDS_HUMAN_CHECK" | "BLOCKED";

interface Props {
  supabaseConfigured: boolean;
  googleLiveReady: boolean;
  geminiConfigured: boolean;
  gmailIntakeLabel: string;
  userEmail: string | null;
  workspace: WorkspaceRecord | null;
  initialRuns: PersistedIntakeRun[];
}

function badgeClass(status: string): string {
  if (status === "READY_TO_SYNC" || status === "SYNCED" || status === "SUCCESS") {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  if (status === "BLOCKED" || status === "FAILED" || status === "SKIPPED_BLOCKED") {
    return "bg-red-50 text-red-800 border-red-200";
  }
  if (status === "PARTIAL" || status === "NEEDS_HUMAN_CHECK") {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200";
}

function engineLabel(engine?: ExtractionEngine): string {
  if (engine === "gemini_flash") return "Gemini Flash + Deterministic Gate";
  if (engine === "candidate_override") return "Simulated Hallucinated AI + Deterministic Gate";
  return "Deterministic Rules + Verification Gate";
}

export default function IntakeWorkspace({
  supabaseConfigured,
  googleLiveReady,
  geminiConfigured,
  gmailIntakeLabel,
  userEmail,
  workspace,
  initialRuns,
}: Props) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("submit");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [playbook, setPlaybook] = useState<PlaybookId>("creator_agency");
  const currentPlaybook = PLAYBOOKS[playbook];

  const [sourceChannel, setSourceChannel] = useState<SourceChannel>(
    currentPlaybook.samples[0].sourceChannel
  );
  const [subject, setSubject] = useState(currentPlaybook.samples[0].subject);
  const [senderHint, setSenderHint] = useState(currentPlaybook.samples[0].senderHint);
  const [rawText, setRawText] = useState(currentPlaybook.samples[0].rawText);
  const [candidateOverride, setCandidateOverride] = useState<ExtractedFields | undefined>(
    currentPlaybook.samples[0].candidateExtraction
  );

  const [submitting, setSubmitting] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [scanningInbox, setScanningInbox] = useState(false);
  const [inboxNotice, setInboxNotice] = useState("");
  const [syncingRunId, setSyncingRunId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState("");
  const [error, setError] = useState("");
  const [latestResult, setLatestResult] = useState<{
    result: VerifiedIntakeResult;
    extractionEngine?: ExtractionEngine;
    saved: boolean;
    deduplicated: boolean;
    runId: string | null;
  } | null>(null);

  const [runs, setRuns] = useState<PersistedIntakeRun[]>(initialRuns);
  const [selectedRunId, setSelectedRunId] = useState<string>(initialRuns[0]?.id || "");

  const [webhookKeys, setWebhookKeys] = useState<WebhookKeyRecord[]>([]);
  const [serviceRoleConfigured, setServiceRoleConfigured] = useState<boolean>(false);
  const [newKeyLabel, setNewKeyLabel] = useState("Website Form / Zapier Inbound");
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const kpis = useMemo(() => {
    let ready = 0;
    let check = 0;
    let blocked = 0;
    let synced = 0;
    for (const r of runs) {
      if (r.status === "READY_TO_SYNC") ready += 1;
      else if (r.status === "NEEDS_HUMAN_CHECK") check += 1;
      else if (r.status === "BLOCKED") blocked += 1;
      if (r.sync_state === "SYNCED") synced += 1;
    }
    return { total: runs.length, ready, check, blocked, synced };
  }, [runs]);

  const filteredRuns = useMemo(() => {
    if (statusFilter === "ALL") return runs;
    return runs.filter((r) => r.status === statusFilter);
  }, [runs, statusFilter]);

  function switchPlaybook(next: PlaybookId) {
    setPlaybook(next);
    const first = PLAYBOOKS[next].samples[0];
    setSourceChannel(first.sourceChannel);
    setSubject(first.subject);
    setSenderHint(first.senderHint);
    setRawText(first.rawText);
    setCandidateOverride(first.candidateExtraction);
    setError("");
  }

  function loadSample(idx: number) {
    const s = currentPlaybook.samples[idx];
    setSourceChannel(s.sourceChannel);
    setSubject(s.subject);
    setSenderHint(s.senderHint);
    setRawText(s.rawText);
    setCandidateOverride(s.candidateExtraction);
    setError("");
  }

  async function handleScanLiveInbox() {
    setError("");
    setInboxNotice("");
    setScanningInbox(true);
    try {
      const res = await fetch("/api/inbox/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playbook, autoSync: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Live Gmail inbox scan failed");
        return;
      }

      const errSuffix =
        Array.isArray(data.errors) && data.errors.length > 0
          ? ` (${data.errors.length} error: ${data.errors[0]})`
          : "";
      const acctHint = data.connectedEmail ? ` in ${data.connectedEmail}` : "";
      setInboxNotice(
        `Scanned Gmail label "${data.label}"${acctHint}: found ${data.foundInLabel}, imported ${data.imported} new, skipped ${data.skippedDuplicates} already processed.${errSuffix}`
      );
      if (data.imported > 0) {
        await refreshRuns(data.runs?.[0]?.runId);
        setActiveTab("audit");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live inbox scan request failed");
    } finally {
      setScanningInbox(false);
    }
  }

  async function refreshRuns(selectId?: string) {
    if (!supabaseConfigured) return;
    const res = await fetch("/api/intake", { method: "GET" });
    if (res.ok) {
      const data = (await res.json()) as { runs?: PersistedIntakeRun[] };
      if (Array.isArray(data.runs)) {
        setRuns(data.runs);
        if (selectId) {
          setSelectedRunId(selectId);
        } else if (data.runs.length > 0 && !data.runs.some((r) => r.id === selectedRunId)) {
          setSelectedRunId(data.runs[0].id);
        }
      }
    }
  }

  async function refreshWebhookKeys() {
    if (!supabaseConfigured) return;
    const res = await fetch("/api/workspace/webhook-keys", { method: "GET" });
    if (res.ok) {
      const data = (await res.json()) as {
        keys?: WebhookKeyRecord[];
        serviceRoleConfigured?: boolean;
      };
      if (Array.isArray(data.keys)) setWebhookKeys(data.keys);
      setServiceRoleConfigured(Boolean(data.serviceRoleConfigured));
    }
  }

  useEffect(() => {
    if (supabaseConfigured) {
      void refreshWebhookKeys();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabaseConfigured]);

  async function handleRunVerification(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSyncNotice("");
    setSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        sourceChannel,
        playbook,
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
        extractionEngine: data.extractionEngine,
        saved: Boolean(data.saved),
        deduplicated: Boolean(data.deduplicated),
        runId: data.runId || null,
      });

      if (data.saved) {
        await refreshRuns(data.runId || undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePdfUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!pdfFile) {
      setError("Please choose a .pdf file first.");
      return;
    }
    setError("");
    setSyncNotice("");
    setPdfUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", pdfFile);
      if (senderHint.trim()) fd.append("senderHint", senderHint.trim());

      const res = await fetch("/api/intake/pdf", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "PDF upload failed");
        return;
      }
      setLatestResult({
        result: data.result,
        extractionEngine: data.extractionEngine,
        saved: Boolean(data.saved),
        deduplicated: Boolean(data.deduplicated),
        runId: data.runId || null,
      });
      setPdfFile(null);
      if (data.saved) {
        await refreshRuns(data.runId || undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF upload error");
    } finally {
      setPdfUploading(false);
    }
  }

  async function handleSyncRun(runId: string) {
    setSyncNotice("");
    setError("");
    setSyncingRunId(runId);
    try {
      const res = await fetch(`/api/intake/${encodeURIComponent(runId)}/sync`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sync failed");
        return;
      }
      const missingHint =
        data.mode === "dry_run" &&
        Array.isArray(data.missingEnvKeys) &&
        data.missingEnvKeys.length > 0
          ? ` - missing in server env: ${data.missingEnvKeys.join(", ")}`
          : "";
      setSyncNotice(
        `Sync finished (${data.mode === "dry_run" ? "dry-run" : "live"}${missingHint}): ${data.syncState}`
      );
      await refreshRuns(runId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync request error");
    } finally {
      setSyncingRunId(null);
    }
  }

  async function handleCreateWebhookKey(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setRevealedSecret(null);
    setCopiedSecret(false);
    setCreatingKey(true);
    try {
      const res = await fetch("/api/workspace/webhook-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newKeyLabel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create webhook key");
        return;
      }
      setRevealedSecret(data.plaintextSecret || null);
      await refreshWebhookKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create webhook key");
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleRevokeWebhookKey(keyId: string) {
    setError("");
    const res = await fetch(`/api/workspace/webhook-keys?id=${encodeURIComponent(keyId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Failed to revoke key");
      return;
    }
    await refreshWebhookKeys();
  }

  function openAuditFilter(filter: StatusFilter) {
    setStatusFilter(filter);
    setActiveTab("audit");
  }

  const selectedRun =
    filteredRuns.find((r) => r.id === selectedRunId) || filteredRuns[0] || null;

  const sortedSyncEvents = useMemo(() => {
    if (!selectedRun?.sync_events) return [];
    return [...selectedRun.sync_events].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
  }, [selectedRun]);

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#13243B]">
      {/* Executive Header */}
      <header className="bg-[#0F1E33] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-semibold text-base tracking-tight">Ops Intake Integrator</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border ${
                  supabaseConfigured
                    ? "bg-emerald-500/15 text-emerald-200 border-emerald-400/30"
                    : "bg-amber-400/15 text-amber-200 border-amber-300/30"
                }`}
              >
                {supabaseConfigured ? "RLS Workspace Locked" : "Local Preview"}
              </span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border ${
                  googleLiveReady
                    ? "bg-sky-500/15 text-sky-200 border-sky-400/30"
                    : "bg-white/10 text-slate-300 border-white/15"
                }`}
              >
                {googleLiveReady ? "Google Sheets + Gmail: Live" : "Google Sync: Dry-Run"}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-slate-200 border border-white/15">
                {geminiConfigured ? "AI: Live Gemini Flash + Gate" : "AI: Deterministic Gate"}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              {workspace
                ? `${workspace.name} - Verified intake into Google Sheets and Gmail Drafts (zero auto-send)`
                : "Deterministic AI Verification Gate for Client Emails, Web Forms, and PDF Quotes"}
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/"
              className="text-slate-300 hover:text-white underline underline-offset-4 transition"
            >
              Public Demo
            </Link>
            {userEmail ? (
              <>
                <span className="text-slate-300 hidden sm:inline">{userEmail}</span>
                <form action="/auth/signout" method="post">
                  <button
                    type="submit"
                    className="bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-lg font-medium transition cursor-pointer"
                  >
                    Sign Out
                  </button>
                </form>
              </>
            ) : (
              <span className="text-amber-200 text-xs">Connect Supabase to save cloud history</span>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => openAuditFilter("ALL")}
            className="text-left bg-white border border-[#D9DEE7] hover:border-[#13243B] rounded-xl p-3.5 transition cursor-pointer"
          >
            <p className="text-[11px] font-medium text-[#64748B] uppercase tracking-wide">
              Total Runs
            </p>
            <p className="text-2xl font-bold mt-1">{kpis.total}</p>
          </button>

          <button
            type="button"
            onClick={() => openAuditFilter("READY_TO_SYNC")}
            className="text-left bg-white border border-emerald-200 hover:border-emerald-400 rounded-xl p-3.5 transition cursor-pointer"
          >
            <p className="text-[11px] font-medium text-emerald-700 uppercase tracking-wide">
              Ready to Sync
            </p>
            <p className="text-2xl font-bold text-emerald-800 mt-1">{kpis.ready}</p>
          </button>

          <button
            type="button"
            onClick={() => openAuditFilter("NEEDS_HUMAN_CHECK")}
            className="text-left bg-white border border-amber-200 hover:border-amber-400 rounded-xl p-3.5 transition cursor-pointer"
          >
            <p className="text-[11px] font-medium text-amber-700 uppercase tracking-wide">
              Needs Human Check
            </p>
            <p className="text-2xl font-bold text-amber-800 mt-1">{kpis.check}</p>
          </button>

          <button
            type="button"
            onClick={() => openAuditFilter("BLOCKED")}
            className="text-left bg-white border border-red-200 hover:border-red-400 rounded-xl p-3.5 transition cursor-pointer"
          >
            <p className="text-[11px] font-medium text-red-700 uppercase tracking-wide">
              Blocked (Protected)
            </p>
            <p className="text-2xl font-bold text-red-800 mt-1">{kpis.blocked}</p>
          </button>

          <button
            type="button"
            onClick={() => openAuditFilter("ALL")}
            className="text-left bg-white border border-sky-200 hover:border-sky-400 rounded-xl p-3.5 transition cursor-pointer col-span-2 sm:col-span-1"
          >
            <p className="text-[11px] font-medium text-sky-700 uppercase tracking-wide">
              Synced to Google
            </p>
            <p className="text-2xl font-bold text-sky-900 mt-1">{kpis.synced}</p>
          </button>
        </section>

        {/* 2-Screen Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9DEE7] pb-3">
          <div className="inline-flex bg-white border border-[#D9DEE7] rounded-xl p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("submit")}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                activeTab === "submit"
                  ? "bg-[#13243B] text-white"
                  : "text-[#475569] hover:bg-[#F2F4F7]"
              }`}
            >
              1. Submit & Verify Intake
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                activeTab === "audit"
                  ? "bg-[#13243B] text-white"
                  : "text-[#475569] hover:bg-[#F2F4F7]"
              }`}
            >
              2. Executive Audit Log ({runs.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {supabaseConfigured && googleLiveReady && (
              <button
                type="button"
                disabled={scanningInbox}
                onClick={handleScanLiveInbox}
                className="text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white px-3.5 py-2 rounded-lg transition cursor-pointer"
              >
                {scanningInbox
                  ? `Scanning "${gmailIntakeLabel}"...`
                  : `Scan Live Inbox (${gmailIntakeLabel})`}
              </button>
            )}
            {supabaseConfigured && (
              <button
                type="button"
                onClick={() => refreshRuns()}
                className="text-xs font-semibold bg-white hover:bg-[#F2F4F7] border border-[#D9DEE7] px-3 py-2 rounded-lg cursor-pointer"
              >
                Refresh Cloud Data
              </button>
            )}
          </div>
        </div>

        {inboxNotice && (
          <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            {inboxNotice}
          </div>
        )}

        {error && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            {error}
          </div>
        )}

        {/* SCREEN 1: Submit & Verify Intake */}
        {activeTab === "submit" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white border border-[#D9DEE7] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">{currentPlaybook.title}</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">{currentPlaybook.subtitle}</p>
                </div>
                <div className="inline-flex bg-[#F2F4F7] border border-[#D9DEE7] rounded-lg p-0.5 gap-0.5">
                  {PLAYBOOK_LIST.map((pb) => (
                    <button
                      key={pb.id}
                      type="button"
                      onClick={() => switchPlaybook(pb.id)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-md transition cursor-pointer ${
                        playbook === pb.id
                          ? "bg-[#13243B] text-white"
                          : "text-[#475569] hover:text-[#13243B]"
                      }`}
                    >
                      {pb.shortLabel}
                    </button>
                  ))}
                </div>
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
                    Simulated hallucinated AI output attached ($42,000 + false approval claim) so
                    you can watch the deterministic gate catch and block it before Google Sheets.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#13243B] hover:bg-[#1e3556] disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-lg transition cursor-pointer"
                >
                  {submitting ? "Extracting & Verifying..." : "Run Verification Gate"}
                </button>
              </form>

              <form
                onSubmit={handlePdfUpload}
                className="border-t border-[#E6EAF0] pt-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold">
                    Or Upload Real PDF Quote / RFQ (&lt;= 5 MB)
                  </label>
                  <span className="text-[11px] text-[#64748B]">Rejects scanned/empty PDFs</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                    className="text-xs file:mr-2.5 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#D9DEE7] file:text-xs file:font-semibold file:bg-[#F2F4F7] hover:file:bg-[#E6EAF0] flex-1 min-w-[200px]"
                  />
                  <button
                    type="submit"
                    disabled={pdfUploading || !pdfFile}
                    className="bg-[#13243B] hover:bg-[#1e3556] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 rounded-lg transition cursor-pointer"
                  >
                    {pdfUploading ? "Parsing PDF..." : "Verify PDF"}
                  </button>
                </div>
              </form>
            </section>

            {/* Right: Live Verification Output */}
            <section className="lg:col-span-6 bg-white border border-[#D9DEE7] rounded-xl p-5 flex flex-col justify-between space-y-4">
              {!latestResult ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 border border-dashed border-[#D9DEE7] rounded-xl space-y-2">
                  <p className="text-sm font-semibold text-[#13243B]">
                    Verification Gate Ready
                  </p>
                  <p className="text-xs text-[#64748B] max-w-sm">
                    Run any sample or drop a real PDF quote on the left. Every extracted field is
                    checked word-for-word against the source text before touching Google Sheets or
                    Gmail Drafts.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${badgeClass(
                          latestResult.result.overallStatus
                        )}`}
                      >
                        {latestResult.result.overallStatus}
                      </span>
                      <span className="text-[11px] bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded">
                        {engineLabel(latestResult.extractionEngine)}
                      </span>
                    </div>
                    <span className="text-xs text-[#64748B]">
                      {latestResult.saved
                        ? latestResult.deduplicated
                          ? "Duplicate caught (returned existing run)"
                          : "Saved to Supabase Postgres"
                        : "Verified locally"}
                    </span>
                  </div>

                  {/* Verified Extracted Fields */}
                  <div className="grid grid-cols-2 gap-2.5 bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3.5 text-xs">
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Company</span>
                      <strong>{latestResult.result.extracted.companyName || "Missing"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Sender</span>
                      <strong>{latestResult.result.extracted.senderName || "Missing"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Reply Email</span>
                      <strong>{latestResult.result.extracted.senderEmail || "Missing"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Budget</span>
                      <strong>{latestResult.result.extracted.budgetAmount || "Not stated"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Target Deadline</span>
                      <strong>{latestResult.result.extracted.deadlineDate || "Not stated"}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Request Type</span>
                      <strong className="capitalize">
                        {latestResult.result.extracted.requestType.replace(/_/g, " ")}
                      </strong>
                    </div>
                  </div>

                  {latestResult.result.flags.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-red-800">
                        Verification Flags Caught ({latestResult.result.flags.length}):
                      </p>
                      {latestResult.result.flags.map((f, i) => (
                        <div
                          key={`${f.code}-${i}`}
                          className="text-xs bg-red-50/70 border border-red-200 rounded-lg px-3 py-2"
                        >
                          <span className="font-semibold uppercase mr-1.5">[{f.severity}]</span>
                          <code className="mr-1.5">{f.code}</code>
                          <span className="text-[#475569]">{f.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-[#13243B]">
                      Safe Gmail Draft Preview (Never Auto-Sent)
                    </p>
                    <p className="text-[#475569]">
                      To: {latestResult.result.safeReplyDraft.to || "[OMITTED - VERIFY EMAIL]"}
                    </p>
                    <p className="text-[#475569]">
                      Subject: {latestResult.result.safeReplyDraft.subject}
                    </p>
                    <pre className="whitespace-pre-wrap font-sans text-[#13243B] mt-2 bg-white border border-[#E6EAF0] rounded p-2.5">
                      {latestResult.result.safeReplyDraft.body}
                    </pre>
                  </div>

                  {latestResult.runId && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={syncingRunId === latestResult.runId}
                        onClick={() => handleSyncRun(latestResult.runId!)}
                        className="bg-[#13243B] hover:bg-[#1e3556] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                      >
                        {syncingRunId === latestResult.runId
                          ? "Syncing to Google..."
                          : "Sync to Google Sheets + Gmail Draft"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRunId(latestResult.runId!);
                          setActiveTab("audit");
                        }}
                        className="bg-[#F2F4F7] hover:bg-[#E6EAF0] border border-[#D9DEE7] text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                      >
                        Inspect Full Audit Trail
                      </button>
                    </div>
                  )}

                  {syncNotice && (
                    <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2">
                      {syncNotice}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SCREEN 2: Executive Audit Log + Side-by-Side Raw Source vs Verified Fields */}
        {activeTab === "audit" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Filterable Run List */}
              <section className="lg:col-span-4 bg-white border border-[#D9DEE7] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Saved Runs ({filteredRuns.length})</h2>
                  <div className="flex flex-wrap gap-1">
                    {(["ALL", "READY_TO_SYNC", "NEEDS_HUMAN_CHECK", "BLOCKED"] as const).map(
                      (f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setStatusFilter(f)}
                          className={`text-[10px] font-semibold px-2 py-1 rounded border cursor-pointer ${
                            statusFilter === f
                              ? "bg-[#13243B] text-white border-[#13243B]"
                              : "bg-white text-[#475569] border-[#D9DEE7] hover:bg-[#F2F4F7]"
                          }`}
                        >
                          {f === "ALL"
                            ? "All"
                            : f === "READY_TO_SYNC"
                              ? "Ready"
                              : f === "NEEDS_HUMAN_CHECK"
                                ? "Check"
                                : "Blocked"}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {filteredRuns.length === 0 ? (
                  <div className="border border-dashed border-[#D9DEE7] rounded-xl p-6 text-center text-xs text-[#64748B]">
                    No runs match this filter yet.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                    {filteredRuns.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setSelectedRunId(r.id);
                          setSyncNotice("");
                        }}
                        className={`w-full text-left border rounded-lg p-3 transition cursor-pointer ${
                          selectedRun?.id === r.id
                            ? "border-[#13243B] bg-[#F8FAFC] ring-1 ring-[#13243B]/10"
                            : "border-[#E6EAF0] hover:bg-[#F8FAFC]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold truncate">
                            {r.subject || "(No subject)"}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${badgeClass(
                              r.status
                            )}`}
                          >
                            {r.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <p className="text-[11px] text-[#64748B] truncate">
                            {r.extracted_json.companyName || "Unknown company"} ·{" "}
                            {r.extracted_json.budgetAmount || "No amount"}
                          </p>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${badgeClass(
                              r.sync_state
                            )}`}
                          >
                            {r.sync_state}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#94A3B8] mt-1">
                          {r.source_channel}
                          {r.source_filename ? ` (${r.source_filename})` : ""} ·{" "}
                          {r.created_at.slice(0, 16).replace("T", " ")} UTC
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Right: Side-by-Side Audit Inspector */}
              <section className="lg:col-span-8 bg-white border border-[#D9DEE7] rounded-xl p-5 space-y-4">
                {!selectedRun ? (
                  <div className="border border-dashed border-[#D9DEE7] rounded-xl p-10 text-center text-xs text-[#64748B]">
                    Select a run on the left to inspect its raw source text, verified fields,
                    safety flags, and Google sync audit trail.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6EAF0] pb-3.5">
                      <div>
                        <h3 className="text-base font-semibold">
                          {selectedRun.subject || "(No subject)"}
                        </h3>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          Idempotency key: <code>{selectedRun.idempotency_key}</code> · Channel:{" "}
                          <code>{selectedRun.source_channel}</code>
                          {selectedRun.source_filename
                            ? ` · File: ${selectedRun.source_filename}`
                            : ""}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={syncingRunId === selectedRun.id}
                        onClick={() => handleSyncRun(selectedRun.id)}
                        className="bg-[#13243B] hover:bg-[#1e3556] disabled:opacity-50 text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition cursor-pointer shrink-0"
                      >
                        {syncingRunId === selectedRun.id
                          ? "Syncing..."
                          : selectedRun.sync_state === "PARTIAL" ||
                              selectedRun.sync_state === "FAILED"
                            ? "Retry Sync"
                            : selectedRun.sync_state === "SYNCED"
                              ? "Re-check Sync (Idempotent)"
                              : "Sync to Google"}
                      </button>
                    </div>

                    {syncNotice && (
                      <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2">
                        {syncNotice}
                      </div>
                    )}

                    {/* External Sync Refs */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`font-semibold px-2 py-0.5 rounded border ${badgeClass(
                          selectedRun.status
                        )}`}
                      >
                        Gate: {selectedRun.status}
                      </span>
                      <span
                        className={`font-semibold px-2 py-0.5 rounded border ${badgeClass(
                          selectedRun.sync_state
                        )}`}
                      >
                        Sync: {selectedRun.sync_state}
                      </span>
                      {selectedRun.sheet_row_range && (
                        <span className="bg-slate-50 border border-[#D9DEE7] px-2 py-0.5 rounded text-[#334155]">
                          Sheet: <code>{selectedRun.sheet_row_range}</code>
                        </span>
                      )}
                      {selectedRun.gmail_draft_id && (
                        <span className="bg-slate-50 border border-[#D9DEE7] px-2 py-0.5 rounded text-[#334155]">
                          Gmail Draft: <code>{selectedRun.gmail_draft_id}</code>
                        </span>
                      )}
                    </div>

                    {selectedRun.last_sync_error && (
                      <div className="text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2">
                        <strong>Last sync error:</strong> {selectedRun.last_sync_error}
                      </div>
                    )}

                    {/* Side-by-Side Raw Source vs Verified Structured Fields */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3.5 space-y-2">
                        <p className="text-xs font-semibold text-[#13243B]">
                          Raw Source Text (Immutable Ground Truth)
                        </p>
                        <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#334155] max-h-56 overflow-y-auto bg-white border border-[#E6EAF0] rounded p-2.5">
                          {selectedRun.raw_text}
                        </pre>
                      </div>

                      <div className="bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3.5 space-y-2.5">
                        <p className="text-xs font-semibold text-[#13243B]">
                          Verified Structured Fields
                        </p>
                        <dl className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <dt className="text-[11px] text-[#64748B]">Company</dt>
                            <dd className="font-semibold">
                              {selectedRun.extracted_json.companyName || "Missing"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-[#64748B]">Sender</dt>
                            <dd className="font-semibold">
                              {selectedRun.extracted_json.senderName || "Missing"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-[#64748B]">Email</dt>
                            <dd className="font-semibold break-all">
                              {selectedRun.extracted_json.senderEmail || "Missing"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-[#64748B]">Budget</dt>
                            <dd className="font-semibold">
                              {selectedRun.extracted_json.budgetAmount || "Not stated"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-[#64748B]">Deadline</dt>
                            <dd className="font-semibold">
                              {selectedRun.extracted_json.deadlineDate || "Not stated"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-[#64748B]">Type</dt>
                            <dd className="font-semibold capitalize">
                              {selectedRun.extracted_json.requestType.replace(/_/g, " ")}
                            </dd>
                          </div>
                        </dl>
                        <div className="text-[11px] text-[#475569] border-t border-[#E6EAF0] pt-2">
                          <span className="font-semibold text-[#13243B]">Summary:</span>{" "}
                          {selectedRun.extracted_json.summary}
                        </div>
                      </div>
                    </div>

                    {/* Verification Flags */}
                    {selectedRun.verification_flags.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-red-800">
                          Verification Flags ({selectedRun.verification_flags.length})
                        </p>
                        {selectedRun.verification_flags.map((f) => (
                          <div
                            key={f.id}
                            className="bg-red-50/70 border border-red-200 rounded-lg px-3 py-2 text-xs"
                          >
                            <strong className="uppercase mr-1.5">[{f.severity}]</strong>
                            <code className="mr-1.5">{f.code}</code>
                            <span className="text-[#475569]">{f.message}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Safe Draft Preview */}
                    <div className="bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg p-3.5 text-xs space-y-1">
                      <p className="font-semibold text-[#13243B]">
                        Staged Gmail Draft (Never Auto-Sent)
                      </p>
                      <p className="text-[#475569]">Subject: {selectedRun.draft_reply_subject}</p>
                      <pre className="whitespace-pre-wrap font-sans text-[#13243B] bg-white border border-[#E6EAF0] rounded p-2.5 mt-1.5">
                        {selectedRun.draft_reply_body}
                      </pre>
                    </div>

                    {/* Append-Only Postgres Sync Events Timeline */}
                    <div className="space-y-2 border-t border-[#E6EAF0] pt-3">
                      <p className="text-xs font-semibold text-[#13243B]">
                        Append-Only Sync Events Audit Trail ({sortedSyncEvents.length})
                      </p>
                      {sortedSyncEvents.length === 0 ? (
                        <p className="text-[11px] text-[#64748B]">
                          No sync attempts recorded yet. Click &quot;Sync to Google&quot; above to
                          run.
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                          {sortedSyncEvents.map((ev) => (
                            <div
                              key={ev.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-[#F8FAFC] border border-[#E6EAF0] rounded-lg px-3 py-2"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`font-semibold px-1.5 py-0.5 rounded border ${badgeClass(
                                    ev.status
                                  )}`}
                                >
                                  {ev.status}
                                </span>
                                <code className="font-semibold text-[#13243B]">{ev.target}</code>
                                <span className="text-[#64748B]">({ev.mode})</span>
                                <span className="text-[#475569]">{ev.detail}</span>
                              </div>
                              <span className="text-[#94A3B8] shrink-0">
                                {ev.created_at.slice(0, 19).replace("T", " ")} UTC
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>
            </div>

            {/* Inbound Webhook Keys Panel */}
            {supabaseConfigured && (
              <section className="bg-white border border-[#D9DEE7] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">
                      Inbound Webhook Keys (SHA-256 Hashed)
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Connect website forms, Zapier, or Make directly to{" "}
                      <code>POST /api/webhook/intake</code> with header <code>x-webhook-key</code>.
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
                      serviceRoleConfigured
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {serviceRoleConfigured
                      ? "Inbound Webhook Active"
                      : "Set SUPABASE_SERVICE_ROLE_KEY in Server Env"}
                  </span>
                </div>

                <form onSubmit={handleCreateWebhookKey} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newKeyLabel}
                    onChange={(e) => setNewKeyLabel(e.target.value)}
                    placeholder="Key label (e.g. Website Quote Form)"
                    className="flex-1 min-w-[220px] text-xs border border-[#D9DEE7] rounded-lg px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={creatingKey}
                    className="bg-[#13243B] hover:bg-[#1e3556] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                  >
                    {creatingKey ? "Generating..." : "Create Webhook Key"}
                  </button>
                </form>

                {revealedSecret && (
                  <div className="bg-amber-50 border border-amber-300 rounded-lg p-3.5 text-xs space-y-2">
                    <p className="font-semibold text-amber-900">
                      Copy your secret webhook key now (shown once; Postgres stores SHA-256 hash
                      only):
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="bg-white border border-amber-200 px-2.5 py-1.5 rounded text-[11px] break-all flex-1">
                        {revealedSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(revealedSecret);
                          setCopiedSecret(true);
                        }}
                        className="bg-amber-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        {copiedSecret ? "Copied" : "Copy Key"}
                      </button>
                    </div>
                  </div>
                )}

                {webhookKeys.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No webhook keys generated yet for this workspace.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E6EAF0] border border-[#E6EAF0] rounded-lg">
                    {webhookKeys.map((k) => (
                      <div
                        key={k.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold">{k.label}</span>{" "}
                          <code className="text-[11px] text-[#64748B] ml-1">{k.key_prefix}...</code>
                          <p className="text-[11px] text-[#64748B]">
                            Created {k.created_at.slice(0, 10)} ·{" "}
                            {k.last_used_at
                              ? `Last used ${k.last_used_at.slice(0, 16).replace("T", " ")} UTC`
                              : "Never used"}
                          </p>
                        </div>
                        {k.revoked_at ? (
                          <span className="text-[11px] text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                            Revoked
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRevokeWebhookKey(k.id)}
                            className="text-[11px] text-red-700 hover:bg-red-50 border border-red-200 px-2.5 py-1 rounded-lg cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
