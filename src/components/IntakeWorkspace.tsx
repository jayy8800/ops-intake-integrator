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
import DraftPreviewCard from "./DraftPreviewCard";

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

function statusPillClass(status: string): string {
  if (status === "READY_TO_SYNC" || status === "SYNCED" || status === "SUCCESS") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200/80";
  }
  if (status === "BLOCKED" || status === "FAILED" || status === "SKIPPED_BLOCKED") {
    return "bg-red-50 text-red-700 border-red-200/80";
  }
  if (status === "PARTIAL" || status === "NEEDS_HUMAN_CHECK") {
    return "bg-amber-50 text-amber-800 border-amber-200/80";
  }
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function statusDotClass(status: string): string {
  if (status === "READY_TO_SYNC" || status === "SYNCED" || status === "SUCCESS") {
    return "bg-emerald-500";
  }
  if (status === "BLOCKED" || status === "FAILED" || status === "SKIPPED_BLOCKED") {
    return "bg-red-500";
  }
  if (status === "PARTIAL" || status === "NEEDS_HUMAN_CHECK") {
    return "bg-amber-500";
  }
  return "bg-slate-400";
}

function sampleDotColor(idx: number): string {
  if (idx === 0) return "bg-emerald-500";
  if (idx === 1) return "bg-red-500";
  return "bg-amber-500";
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
  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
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
  const [activeSampleIdx, setActiveSampleIdx] = useState<number | null>(0);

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
  const [webhooksOpen, setWebhooksOpen] = useState(false);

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
    setActiveSampleIdx(0);
    setError("");
  }

  function loadSample(idx: number) {
    const s = currentPlaybook.samples[idx];
    setSourceChannel(s.sourceChannel);
    setSubject(s.subject);
    setSenderHint(s.senderHint);
    setRawText(s.rawText);
    setCandidateOverride(s.candidateExtraction);
    setActiveSampleIdx(idx);
    setError("");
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
        `Scanned "${data.label}"${acctHint}: found ${data.foundInLabel}, imported ${data.imported} new, skipped ${data.skippedDuplicates} already processed.${errSuffix}`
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
    <div className="min-h-screen bg-[#FAFAFB] text-slate-950">
      {/* Sleek Glassmorphic Top Navbar */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-white/90 border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-950 text-white flex items-center justify-center shrink-0 shadow-xs">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path
                  d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm tracking-tight text-slate-950 truncate">
                  {workspace ? workspace.name : "Ops Intake Integrator"}
                </span>
                <div className="hidden md:flex items-center gap-1.5 text-[11px] font-medium">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    RLS Locked
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
                      googleLiveReady
                        ? "bg-sky-50 text-sky-700 border-sky-200/80"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        googleLiveReady ? "bg-sky-500" : "bg-slate-400"
                      }`}
                    />
                    {googleLiveReady ? "Google Live" : "Dry-Run"}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/90">
                    {geminiConfigured ? "Gemini Flash" : "Deterministic"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs shrink-0">
            <Link
              href="/"
              className="hidden sm:inline-flex items-center gap-1 text-slate-500 hover:text-slate-950 font-medium px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition"
            >
              Public Demo
            </Link>
            {userEmail && (
              <span className="hidden lg:inline text-slate-400 font-mono text-[11px]">
                {userEmail}
              </span>
            )}
            {userEmail && (
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer"
                >
                  Sign Out
                </button>
              </form>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Executive KPI Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            {
              label: "Total Runs",
              value: kpis.total,
              filter: "ALL" as StatusFilter,
              accent: "bg-slate-900",
              numColor: "text-slate-950",
            },
            {
              label: "Ready to Sync",
              value: kpis.ready,
              filter: "READY_TO_SYNC" as StatusFilter,
              accent: "bg-emerald-500",
              numColor: "text-emerald-700",
            },
            {
              label: "Needs Check",
              value: kpis.check,
              filter: "NEEDS_HUMAN_CHECK" as StatusFilter,
              accent: "bg-amber-500",
              numColor: "text-amber-700",
            },
            {
              label: "Blocked",
              value: kpis.blocked,
              filter: "BLOCKED" as StatusFilter,
              accent: "bg-red-500",
              numColor: "text-red-700",
            },
            {
              label: "Synced to Google",
              value: kpis.synced,
              filter: "ALL" as StatusFilter,
              accent: "bg-sky-500",
              numColor: "text-sky-700",
            },
          ].map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => openAuditFilter(kpi.filter)}
              className="group relative text-left card-elevated rounded-2xl border border-slate-200/80 hover:border-slate-300 px-4 py-3.5 transition overflow-hidden cursor-pointer"
            >
              <span className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${kpi.accent}`} />
              <p className="text-[11px] font-medium text-slate-500 pl-2">{kpi.label}</p>
              <p className={`text-2xl font-semibold tracking-tight tabular-nums mt-0.5 pl-2 ${kpi.numColor}`}>
                {kpi.value}
              </p>
            </button>
          ))}
        </section>

        {/* Action & Tab Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-slate-200/70 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition cursor-pointer ${
                activeTab === "audit"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 12h6M9 16h6M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-7-6z" />
              </svg>
              Executive Audit Log
              <span className="font-mono text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md">
                {runs.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("submit")}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition cursor-pointer ${
                activeTab === "submit"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>
              Manual Test & PDF Upload
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {supabaseConfigured && googleLiveReady && (
              <button
                type="button"
                disabled={scanningInbox}
                onClick={handleScanLiveInbox}
                className="inline-flex items-center gap-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl shadow-xs transition cursor-pointer"
              >
                <svg
                  className={`w-3.5 h-3.5 ${scanningInbox ? "animate-spin" : ""}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" strokeLinecap="round" />
                  <path d="M21 3v5h-5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {scanningInbox
                  ? `Scanning "${gmailIntakeLabel}"...`
                  : `Scan Live Inbox (${gmailIntakeLabel})`}
              </button>
            )}
            {supabaseConfigured && (
              <button
                type="button"
                onClick={() => refreshRuns()}
                className="inline-flex items-center gap-1.5 text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 rounded-xl shadow-2xs transition cursor-pointer"
              >
                Refresh
              </button>
            )}
          </div>
        </div>

        {/* Toast Banners */}
        {inboxNotice && (
          <div className="flex items-center gap-2.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200/90 rounded-xl px-4 py-3 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span>{inboxNotice}</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2.5 text-xs text-red-800 bg-red-50 border border-red-200/90 rounded-xl px-4 py-3 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* SCREEN 1: Executive Audit Log (Default Landing inside /dashboard) */}
        {activeTab === "audit" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Master List */}
              <section className="lg:col-span-4 card-elevated rounded-2xl border border-slate-200/80 overflow-hidden">
                <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
                  <span className="text-xs font-semibold text-slate-800">
                    Intake Queue ({filteredRuns.length})
                  </span>
                  <div className="inline-flex gap-1">
                    {(["ALL", "READY_TO_SYNC", "NEEDS_HUMAN_CHECK", "BLOCKED"] as const).map(
                      (f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setStatusFilter(f)}
                          className={`text-[10px] font-medium px-2 py-1 rounded-md transition cursor-pointer ${
                            statusFilter === f
                              ? "bg-slate-950 text-white"
                              : "text-slate-500 hover:bg-slate-200/70"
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
                  <div className="p-8 text-center text-xs text-slate-400">
                    No runs match this filter.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
                    {filteredRuns.map((r) => {
                      const isSelected = selectedRun?.id === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSelectedRunId(r.id);
                            setSyncNotice("");
                          }}
                          className={`w-full text-left px-4 py-3.5 transition cursor-pointer relative ${
                            isSelected ? "bg-slate-950/[0.03]" : "hover:bg-slate-50/80"
                          }`}
                        >
                          {isSelected && (
                            <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-slate-950" />
                          )}
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[13px] font-semibold text-slate-950 truncate">
                              {r.subject || "(No subject)"}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${statusPillClass(
                                r.status
                              )}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass(r.status)}`} />
                              {r.status === "READY_TO_SYNC"
                                ? "Ready"
                                : r.status === "NEEDS_HUMAN_CHECK"
                                  ? "Check"
                                  : "Blocked"}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-1.5 text-xs">
                            <span className="text-slate-600 truncate">
                              {r.extracted_json.companyName || "Unknown company"}
                              {r.extracted_json.budgetAmount
                                ? ` · ${r.extracted_json.budgetAmount}`
                                : ""}
                            </span>
                            <span
                              className={`text-[10px] font-mono font-medium px-1.5 py-0.5 rounded border shrink-0 ${statusPillClass(
                                r.sync_state
                              )}`}
                            >
                              {r.sync_state}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 mt-1.5 text-[10px] text-slate-400 font-mono">
                            <span>{r.source_channel}</span>
                            <span>·</span>
                            <span>{r.created_at.slice(0, 16).replace("T", " ")} UTC</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Right Detail Inspector */}
              <section className="lg:col-span-8 card-elevated rounded-2xl border border-slate-200/80 p-6 space-y-5">
                {!selectedRun ? (
                  <div className="p-12 text-center text-xs text-slate-400">
                    Select any run on the left to inspect its verification proof and sync history.
                  </div>
                ) : (
                  <>
                    {/* Header Row */}
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                      <div className="space-y-1.5 min-w-0">
                        <h2 className="text-lg font-semibold tracking-tight text-slate-950 truncate">
                          {selectedRun.subject || "(No subject)"}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold px-2.5 py-0.5 rounded-full border ${statusPillClass(
                              selectedRun.status
                            )}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass(selectedRun.status)}`} />
                            {selectedRun.status}
                          </span>
                          <span
                            className={`font-mono font-medium px-2 py-0.5 rounded-full border ${statusPillClass(
                              selectedRun.sync_state
                            )}`}
                          >
                            Sync: {selectedRun.sync_state}
                          </span>
                          <span className="font-mono text-slate-400">
                            key:{selectedRun.idempotency_key.slice(0, 12)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={syncingRunId === selectedRun.id}
                        onClick={() => handleSyncRun(selectedRun.id)}
                        className="inline-flex items-center gap-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-xs transition cursor-pointer shrink-0"
                      >
                        {syncingRunId === selectedRun.id
                          ? "Syncing..."
                          : selectedRun.sync_state === "PARTIAL" ||
                              selectedRun.sync_state === "FAILED"
                            ? "Retry Failed Target"
                            : selectedRun.sync_state === "SYNCED"
                              ? "Verify Idempotent Sync"
                              : "Sync to Google"}
                      </button>
                    </div>

                    {syncNotice && (
                      <div className="text-xs bg-emerald-50 border border-emerald-200/90 text-emerald-900 rounded-xl px-3.5 py-2.5">
                        {syncNotice}
                      </div>
                    )}

                    {/* External Sync Reference Chips */}
                    {(selectedRun.sheet_row_range || selectedRun.gmail_draft_id) && (
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        {selectedRun.sheet_row_range && (
                          <span className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200/90 text-slate-700 px-2.5 py-1 rounded-lg font-mono">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Sheet: {selectedRun.sheet_row_range}
                          </span>
                        )}
                        {selectedRun.gmail_draft_id && (
                          <span className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200/90 text-slate-700 px-2.5 py-1 rounded-lg font-mono">
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                            Gmail Draft: {selectedRun.gmail_draft_id}
                          </span>
                        )}
                        {selectedRun.source_filename && (
                          <span className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200/90 text-slate-700 px-2.5 py-1 rounded-lg font-mono">
                            PDF: {selectedRun.source_filename}
                          </span>
                        )}
                      </div>
                    )}

                    {selectedRun.last_sync_error && (
                      <div className="text-xs bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5">
                        <strong>Last sync error:</strong> {selectedRun.last_sync_error}
                      </div>
                    )}

                    {/* Side-by-Side Ground Truth vs Verified Structured Output */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Raw Source Text
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            Immutable Input
                          </span>
                        </div>
                        <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-700 bg-white border border-slate-200/70 rounded-lg p-3 max-h-56 overflow-y-auto">
                          {selectedRun.raw_text}
                        </pre>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Verified Structured Fields
                          </span>
                          <span className="text-[10px] font-medium text-emerald-700">
                            Checked vs Source
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {[
                            {
                              k: "Company / Brand",
                              v: selectedRun.extracted_json.companyName,
                              field: "companyName",
                            },
                            {
                              k: "Contact",
                              v: selectedRun.extracted_json.senderName,
                              field: "senderName",
                            },
                            {
                              k: "Email",
                              v: selectedRun.extracted_json.senderEmail,
                              field: "senderEmail",
                            },
                            {
                              k: "Budget / Rate",
                              v: selectedRun.extracted_json.budgetAmount,
                              field: "budgetAmount",
                            },
                            {
                              k: "Deadline",
                              v: selectedRun.extracted_json.deadlineDate,
                              field: "deadlineDate",
                            },
                            {
                              k: "Request Type",
                              v: selectedRun.extracted_json.requestType.replace(/_/g, " "),
                              field: "requestType",
                            },
                          ].map((item) => {
                            const hasFlag = selectedRun.verification_flags.some(
                              (f) => f.field === item.field
                            );
                            return (
                              <div
                                key={item.k}
                                className={`rounded-lg border px-2.5 py-2 bg-white ${
                                  hasFlag ? "border-red-200 bg-red-50/40" : "border-slate-200/70"
                                }`}
                              >
                                <span className="block text-[10px] text-slate-400 font-medium">
                                  {item.k}
                                </span>
                                <span
                                  className={`block font-semibold mt-0.5 truncate capitalize ${
                                    hasFlag
                                      ? "text-red-700"
                                      : item.v
                                        ? "text-slate-900"
                                        : "text-slate-400"
                                  }`}
                                >
                                  {item.v || "Not stated"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-slate-600 bg-white border border-slate-200/70 rounded-lg px-3 py-2 leading-relaxed">
                          <span className="font-semibold text-slate-800">Summary: </span>
                          {selectedRun.extracted_json.summary}
                        </p>
                      </div>
                    </div>

                    {/* Verification Flags */}
                    {selectedRun.verification_flags.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700">
                          Verification Flags ({selectedRun.verification_flags.length})
                        </p>
                        <div className="space-y-1.5">
                          {selectedRun.verification_flags.map((f) => (
                            <div
                              key={f.id}
                              className="flex items-start gap-2 bg-red-50/80 border border-red-200/80 rounded-xl px-3.5 py-2.5 text-xs"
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

                    {/* Realistic Gmail Draft Preview */}
                    <DraftPreviewCard
                      to={
                        selectedRun.verification_flags.some((f) => f.field === "senderEmail")
                          ? null
                          : selectedRun.extracted_json.senderEmail
                      }
                      subject={selectedRun.draft_reply_subject}
                      body={selectedRun.draft_reply_body}
                      threaded={Boolean(selectedRun.gmail_thread_id)}
                    />

                    {/* Vertical Timeline for Append-Only Sync Events */}
                    <div className="pt-2 border-t border-slate-100 space-y-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Append-Only Sync Audit Timeline ({sortedSyncEvents.length})
                      </p>
                      {sortedSyncEvents.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          No sync attempts recorded yet. Click Sync to Google above.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                          {sortedSyncEvents.map((ev) => (
                            <div
                              key={ev.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50/80 border border-slate-200/70 rounded-xl px-3.5 py-2"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass(ev.status)}`} />
                                <span
                                  className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border ${statusPillClass(
                                    ev.status
                                  )}`}
                                >
                                  {ev.status}
                                </span>
                                <code className="font-mono font-semibold text-slate-900">
                                  {ev.target}
                                </code>
                                <span className="text-slate-500">{ev.detail}</span>
                              </div>
                              <span className="font-mono text-[10px] text-slate-400 shrink-0">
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

            {/* Collapsible Inbound Webhook Keys Drawer */}
            {supabaseConfigured && (
              <section className="card-elevated rounded-2xl border border-slate-200/80 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setWebhooksOpen((v) => !v)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 text-left">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="m21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-950">
                        Inbound Webhook Keys (SHA-256 Hashed)
                      </p>
                      <p className="text-xs text-slate-500">
                        Connect website forms, Zapier, or Make directly to{" "}
                        <code className="font-mono text-slate-700">POST /api/webhook/intake</code>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                        serviceRoleConfigured
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {serviceRoleConfigured ? "Active" : "Needs Service Key"}
                    </span>
                    <svg
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        webhooksOpen ? "rotate-180" : ""
                      }`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                </button>

                {webhooksOpen && (
                  <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4">
                    <form onSubmit={handleCreateWebhookKey} className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={newKeyLabel}
                        onChange={(e) => setNewKeyLabel(e.target.value)}
                        placeholder="Key label (e.g. Website Quote Form)"
                        className="flex-1 min-w-[220px] text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-slate-950/10"
                      />
                      <button
                        type="submit"
                        disabled={creatingKey}
                        className="bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium px-4 py-2.5 rounded-xl cursor-pointer"
                      >
                        {creatingKey ? "Generating..." : "Create Webhook Key"}
                      </button>
                    </form>

                    {revealedSecret && (
                      <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-xs space-y-2">
                        <p className="font-semibold text-amber-950">
                          Copy your secret key now (shown once; Postgres stores SHA-256 hash only):
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="bg-white border border-amber-200 px-3 py-2 rounded-lg font-mono text-[11px] break-all flex-1">
                            {revealedSecret}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(revealedSecret);
                              setCopiedSecret(true);
                            }}
                            className="bg-amber-900 hover:bg-amber-950 text-white text-xs font-medium px-3.5 py-2 rounded-lg cursor-pointer"
                          >
                            {copiedSecret ? "Copied" : "Copy Key"}
                          </button>
                        </div>
                      </div>
                    )}

                    {webhookKeys.length === 0 ? (
                      <p className="text-xs text-slate-400">No webhook keys created yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                        {webhookKeys.map((k) => (
                          <div
                            key={k.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs bg-white"
                          >
                            <div>
                              <span className="font-semibold text-slate-900">{k.label}</span>{" "}
                              <code className="font-mono text-[11px] text-slate-500 ml-1">
                                {k.key_prefix}...
                              </code>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Created {k.created_at.slice(0, 10)} ·{" "}
                                {k.last_used_at
                                  ? `Last used ${k.last_used_at.slice(0, 16).replace("T", " ")} UTC`
                                  : "Never used"}
                              </p>
                            </div>
                            {k.revoked_at ? (
                              <span className="text-[11px] text-red-700 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full">
                                Revoked
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRevokeWebhookKey(k.id)}
                                className="text-[11px] font-medium text-red-700 hover:bg-red-50 border border-red-200 px-3 py-1 rounded-lg cursor-pointer"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* SCREEN 2: Manual Test & PDF Quote Upload */}
        {activeTab === "submit" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-6 card-elevated rounded-2xl border border-slate-200/80 p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-950">{currentPlaybook.title}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">{currentPlaybook.subtitle}</p>
                </div>
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg gap-0.5">
                  {PLAYBOOK_LIST.map((pb) => (
                    <button
                      key={pb.id}
                      type="button"
                      onClick={() => switchPlaybook(pb.id)}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-md transition cursor-pointer ${
                        playbook === pb.id
                          ? "bg-white text-slate-950 shadow-2xs"
                          : "text-slate-500 hover:text-slate-900"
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
                    className={`inline-flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full border transition cursor-pointer ${
                      activeSampleIdx === idx
                        ? "bg-slate-950 text-white border-slate-950"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${sampleDotColor(idx)}`} />
                    {s.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleRunVerification} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 uppercase tracking-wide">
                      Channel
                    </label>
                    <select
                      value={sourceChannel}
                      onChange={(e) => setSourceChannel(e.target.value as SourceChannel)}
                      className="w-full text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    >
                      <option value="email">Email</option>
                      <option value="web_form">Web Form</option>
                      <option value="pdf_text">PDF Quote Text</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 uppercase tracking-wide">
                      Sender Hint
                    </label>
                    <input
                      type="text"
                      value={senderHint}
                      onChange={(e) => {
                        setSenderHint(e.target.value);
                        setCandidateOverride(undefined);
                        setActiveSampleIdx(null);
                      }}
                      placeholder="Name <email@company.com>"
                      className="w-full text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                    />
                  </div>
                </div>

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
                    className="w-full text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3 py-2.5"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 uppercase tracking-wide">
                    Raw Client Message
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={rawText}
                    onChange={(e) => {
                      setRawText(e.target.value);
                      setCandidateOverride(undefined);
                      setActiveSampleIdx(null);
                    }}
                    className="w-full text-xs leading-relaxed bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-3 font-mono"
                  />
                </div>

                {candidateOverride && (
                  <div className="text-xs bg-red-50 border border-red-200 text-red-900 rounded-xl px-3.5 py-2.5">
                    Simulated hallucinated AI output attached ({candidateOverride.budgetAmount} +
                    false approval) so you can test the deterministic block gate.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium py-3 rounded-xl shadow-xs transition cursor-pointer"
                >
                  {submitting ? "Extracting & Verifying..." : "Run Verification Gate & Save"}
                </button>
              </form>

              {/* PDF Upload Box */}
              <form
                onSubmit={handlePdfUpload}
                className="border-t border-slate-100 pt-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Upload Real PDF Quote / RFQ (&lt;= 5 MB)
                  </span>
                  <span className="text-[11px] text-slate-400">Text PDFs · 422 on scans</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 bg-slate-50 border border-dashed border-slate-300 rounded-xl p-3">
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                    className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-medium file:bg-white hover:file:bg-slate-50 flex-1 min-w-[180px]"
                  />
                  <button
                    type="submit"
                    disabled={pdfUploading || !pdfFile}
                    className="bg-slate-950 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium px-4 py-2 rounded-lg transition cursor-pointer"
                  >
                    {pdfUploading ? "Parsing..." : "Verify PDF"}
                  </button>
                </div>
              </form>
            </section>

            {/* Right: Instant Result Card */}
            <section className="lg:col-span-6 card-elevated rounded-2xl border border-slate-200/80 p-6 min-h-[480px] flex flex-col">
              {!latestResult ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-10 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-2">
                  <p className="text-sm font-semibold text-slate-900">Verification Gate Ready</p>
                  <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                    Run a sample, drop a PDF quote, or click{" "}
                    <strong>Scan Live Inbox ({gmailIntakeLabel})</strong> above to process real
                    business emails automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${statusPillClass(
                        latestResult.result.overallStatus
                      )}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${statusDotClass(
                          latestResult.result.overallStatus
                        )}`}
                      />
                      {latestResult.result.overallStatus}
                    </span>
                    <span className="text-xs text-slate-500">
                      {latestResult.saved
                        ? latestResult.deduplicated
                          ? "Duplicate caught (returned existing run)"
                          : "Saved to Supabase Postgres"
                        : "Verified locally"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {[
                      { k: currentPlaybook.fieldLabels.company, v: latestResult.result.extracted.companyName },
                      { k: "Contact", v: latestResult.result.extracted.senderName },
                      { k: "Email", v: latestResult.result.extracted.senderEmail },
                      { k: currentPlaybook.fieldLabels.budget, v: latestResult.result.extracted.budgetAmount },
                      { k: currentPlaybook.fieldLabels.deadline, v: latestResult.result.extracted.deadlineDate },
                      {
                        k: "Type",
                        v: latestResult.result.extracted.requestType.replace(/_/g, " "),
                      },
                    ].map((item) => (
                      <div
                        key={item.k}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs"
                      >
                        <span className="block text-[10px] uppercase text-slate-400 font-medium">
                          {item.k}
                        </span>
                        <span className="block font-semibold text-slate-900 mt-0.5 truncate capitalize">
                          {item.v || "Not stated"}
                        </span>
                      </div>
                    ))}
                  </div>

                  {latestResult.result.flags.length > 0 && (
                    <div className="space-y-1.5">
                      {latestResult.result.flags.map((f, i) => (
                        <div
                          key={`${f.code}-${i}`}
                          className="text-xs bg-red-50/80 border border-red-200 rounded-xl px-3.5 py-2"
                        >
                          <strong className="uppercase text-red-700 mr-1.5">[{f.severity}]</strong>
                          <code className="font-mono text-red-900 mr-1.5">{f.code}</code>
                          <span className="text-slate-700">{f.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <DraftPreviewCard
                    to={latestResult.result.safeReplyDraft.to}
                    subject={latestResult.result.safeReplyDraft.subject}
                    body={latestResult.result.safeReplyDraft.body}
                  />

                  {latestResult.runId && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={syncingRunId === latestResult.runId}
                        onClick={() => handleSyncRun(latestResult.runId!)}
                        className="bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium px-4 py-2.5 rounded-xl cursor-pointer"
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
                        className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium px-4 py-2.5 rounded-xl cursor-pointer"
                      >
                        Open in Audit Log
                      </button>
                    </div>
                  )}

                  {syncNotice && (
                    <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3.5 py-2.5">
                      {syncNotice}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
