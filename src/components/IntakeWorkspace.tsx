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
type ActiveView = "inbox" | "new" | "connections";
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

function statusMeta(status: string) {
  if (status === "READY_TO_SYNC") {
    return {
      label: "Verified",
      badge: "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]",
      dot: "bg-emerald-400",
    };
  }
  if (status === "BLOCKED") {
    return {
      label: "Blocked",
      badge: "bg-[#2B1317] text-red-300 border-[#5B2129]",
      dot: "bg-red-400",
    };
  }
  return {
    label: "Needs Check",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    dot: "bg-amber-400",
  };
}

function channelLabel(ch: string): string {
  if (ch === "email") return "Email";
  if (ch === "web_form") return "Web Form";
  if (ch === "pdf_text") return "PDF";
  return ch;
}

function humanSyncEvent(ev: { target: string; status: string; detail: string }) {
  if (ev.target === "google_sheets") {
    if (ev.status === "SUCCESS") return "Added verified row to Google Sheets";
    if (ev.status === "SKIPPED_BLOCKED") return "Stopped Google Sheets write (unverified claim caught)";
    if (ev.status === "SKIPPED_ALREADY_SYNCED") return "Already logged in Google Sheets (duplicate prevented)";
    if (ev.status === "DRY_RUN") return "Simulated Google Sheets write (dry-run mode)";
    return "Google Sheets sync failed";
  }
  if (ev.target === "gmail_draft") {
    if (ev.status === "SUCCESS") return "Saved reply draft in Gmail";
    if (ev.status === "SKIPPED_ALREADY_SYNCED") return "Gmail draft already saved (duplicate prevented)";
    if (ev.status === "DRY_RUN") return "Simulated Gmail draft (dry-run mode)";
    return "Gmail draft creation failed";
  }
  return ev.detail;
}

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return iso.slice(0, 10);
}

function sampleDotColor(idx: number): string {
  if (idx === 0) return "bg-emerald-400";
  if (idx === 1) return "bg-red-400";
  return "bg-amber-400";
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
  const [activeView, setActiveView] = useState<ActiveView>("inbox");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [showTechnical, setShowTechnical] = useState(false);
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
  const [newKeyLabel, setNewKeyLabel] = useState("Agency Inquiry Form / Tally");
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const counts = useMemo(() => {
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

  const selectedRun =
    filteredRuns.find((r) => r.id === selectedRunId) || filteredRuns[0] || null;

  const sortedSyncEvents = useMemo(() => {
    if (!selectedRun?.sync_events) return [];
    return [...selectedRun.sync_events].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
  }, [selectedRun]);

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
        setError(data.error || "Gmail inbox check failed");
        return;
      }

      const errSuffix =
        Array.isArray(data.errors) && data.errors.length > 0
          ? ` (${data.errors.length} issue: ${data.errors[0]})`
          : "";
      const acctHint = data.connectedEmail ? ` (${data.connectedEmail})` : "";
      setInboxNotice(
        `Checked Gmail label "${data.label}"${acctHint}: ${data.imported} new imported, ${data.skippedDuplicates} already processed.${errSuffix}`
      );
      if (data.imported > 0) {
        await refreshRuns(data.runs?.[0]?.runId);
        setActiveView("inbox");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gmail inbox check failed");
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
      const modeText = data.mode === "dry_run" ? "dry-run" : "live";
      setSyncNotice(
        data.syncState === "SYNCED"
          ? `Synced cleanly (${modeText}). Your Google Sheet and Gmail Draft are up to date.`
          : `Sync finished (${modeText}): ${data.syncState}`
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

  const userInitials = (userEmail || workspace?.name || "OP").slice(0, 2).toUpperCase();

  const selectedFieldRows = useMemo(() => {
    if (!selectedRun) return [];
    const ex = selectedRun.extracted_json;
    const flags = selectedRun.verification_flags;

    const rows = [
      { label: "Brand / Company", value: ex.companyName, field: "companyName", mono: false },
      { label: "Contact", value: ex.senderName, field: "senderName", mono: false },
      { label: "Reply Email", value: ex.senderEmail, field: "senderEmail", mono: true },
      { label: "Gross Offer", value: ex.budgetAmount, field: "budgetAmount", mono: true },
      { label: "Target Date", value: ex.deadlineDate, field: "deadlineDate", mono: true },
      {
        label: "Request Type",
        value: ex.requestType ? ex.requestType.replace(/_/g, " ") : null,
        field: "requestType",
        mono: false,
      },
    ];

    return rows.map((row) => {
      const flag = flags.find((f) => f.field === row.field);
      const status: "matched" | "flagged" | "missing" = flag
        ? "flagged"
        : row.value
          ? "matched"
          : "missing";
      return { ...row, status, flagMessage: flag?.message || null };
    });
  }, [selectedRun]);

  const matchedFieldCount = selectedFieldRows.filter((r) => r.status === "matched").length;
  const flaggedFieldCount = selectedFieldRows.filter((r) => r.status === "flagged").length;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col lg:flex-row bg-[#050608] text-zinc-100 lg:overflow-hidden">
      {/* 1. Slim Obsidian Left Rail */}
      <aside className="bg-[#090B0F] text-zinc-400 flex lg:flex-col items-center justify-between px-4 py-3 lg:py-4 lg:px-0 lg:w-14 shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08]">
        <div className="flex lg:flex-col items-center gap-3 lg:gap-4">
          <Link
            href="/"
            title="Public Demo"
            className="w-8 h-8 rounded-full bg-[#1F242D] border border-white/20 flex items-center justify-center shrink-0"
          >
            <svg className="w-3.5 h-3.5 text-zinc-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M6.5 14.5 14.5 6.5M9 17.5 17.5 9M5 10.5 10.5 5" strokeLinecap="round" />
            </svg>
          </Link>

          <nav className="flex lg:flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveView("inbox")}
              title="Incoming Deals"
              className={`h-9 px-2.5 lg:px-0 lg:w-9 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeView === "inbox"
                  ? "bg-[#181C24] text-white border border-white/[0.14]"
                  : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M22 12h-6l-2 3h-4l-2-3H2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="lg:hidden">Deals</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView("new")}
              title="New Deal or PDF"
              className={`h-9 px-2.5 lg:px-0 lg:w-9 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeView === "new"
                  ? "bg-[#181C24] text-white border border-white/[0.14]"
                  : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>
              <span className="lg:hidden">New</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView("connections")}
              title="Connections & Webhooks"
              className={`h-9 px-2.5 lg:px-0 lg:w-9 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeView === "connections"
                  ? "bg-[#181C24] text-white border border-white/[0.14]"
                  : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="lg:hidden">Connect</span>
            </button>
          </nav>
        </div>

        <div className="flex lg:flex-col items-center gap-2.5">
          {userEmail && (
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                title={`Sign out (${userEmail})`}
                className="w-8 h-8 rounded-full bg-[#181C24] hover:bg-[#222834] border border-white/[0.14] text-[11px] font-semibold text-zinc-200 flex items-center justify-center cursor-pointer transition"
              >
                {userInitials}
              </button>
            </form>
          )}
        </div>
      </aside>

      {/* 2. VIEW: INCOMING DEALS TRIAGE (DEFAULT 3-PANE OBSIDIAN WORKSPACE) */}
      {activeView === "inbox" && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 min-w-0">
          {/* Middle Column: Incoming Deals Queue */}
          <section className="w-full lg:w-[340px] shrink-0 bg-[#0B0D12] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col min-h-0">
            <div className="px-4 pt-4 pb-3 space-y-2.5 border-b border-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm font-semibold text-zinc-100 tracking-tight">
                    Incoming Deals
                  </h1>
                  <span className="font-mono text-[11px] bg-white/[0.06] text-zinc-400 px-1.5 py-0.5 rounded">
                    {counts.total}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView("new")}
                  className="bg-white hover:bg-zinc-200 text-[#050608] text-xs font-semibold px-2.5 py-1 rounded-md transition cursor-pointer"
                >
                  + New Deal
                </button>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { key: "ALL", label: `All ${counts.total}` },
                    { key: "BLOCKED", label: `Blocked ${counts.blocked}` },
                    { key: "READY_TO_SYNC", label: `Verified ${counts.ready}` },
                    { key: "NEEDS_HUMAN_CHECK", label: `Check ${counts.check}` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`text-[11px] px-2.5 py-1 rounded-md whitespace-nowrap transition cursor-pointer ${
                      statusFilter === tab.key
                        ? "bg-[#181C24] text-white font-medium border border-white/[0.14]"
                        : "text-zinc-500 hover:text-zinc-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Live Gmail Label Scan Bar */}
              {supabaseConfigured && googleLiveReady && (
                <div className="flex items-center justify-between gap-2 bg-[#11141B] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300 font-medium truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                    Gmail: {gmailIntakeLabel}
                  </span>
                  <button
                    type="button"
                    disabled={scanningInbox}
                    onClick={handleScanLiveInbox}
                    className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    {scanningInbox ? "Checking..." : "Check now"}
                  </button>
                </div>
              )}
            </div>

            {/* Queue List */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredRuns.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  No deals match this filter.
                </div>
              ) : (
                filteredRuns.map((r) => {
                  const isSelected = selectedRun?.id === r.id;
                  const meta = statusMeta(r.status);
                  const budget = r.extracted_json.budgetAmount;
                  const company =
                    r.extracted_json.companyName ||
                    r.extracted_json.senderName ||
                    "Inbound Deal";
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedRunId(r.id);
                        setSyncNotice("");
                        setError("");
                      }}
                      className={`w-full text-left px-3 py-3 rounded-xl border transition cursor-pointer ${
                        isSelected
                          ? "bg-[#151922] border-white/[0.14]"
                          : "bg-transparent border-transparent hover:bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[13px] truncate ${
                            isSelected ? "font-semibold text-white" : "font-medium text-zinc-200"
                          }`}
                        >
                          {company}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                          {formatShortTime(r.created_at)}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-500 truncate mt-0.5">
                        {r.subject || "(No subject)"}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded border ${meta.badge}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                            {meta.label}
                          </span>
                          <span className="text-[10px] text-zinc-500">
                            {channelLabel(r.source_channel)}
                          </span>
                        </div>

                        {budget && (
                          <span
                            className={`font-mono text-xs font-medium ${
                              r.status === "BLOCKED" ? "text-red-400" : "text-zinc-200"
                            }`}
                          >
                            {budget}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer Summary */}
            <div className="px-4 py-2.5 bg-[#090B0F] border-t border-white/[0.07] flex items-center justify-between text-[11px] text-zinc-500">
              <span>
                {counts.synced} of {counts.total} synced to Sheets
              </span>
              <button
                type="button"
                onClick={() => refreshRuns()}
                className="font-medium text-zinc-300 hover:text-white cursor-pointer"
              >
                Refresh
              </button>
            </div>
          </section>

          {/* Right Column: Verification Inspector & Staged Draft */}
          <main className="flex-1 bg-[#0D0F13] flex flex-col min-h-0 min-w-0">
            {/* Top Action Bar */}
            <header className="h-14 px-6 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0 bg-[#0B0D12]/90">
              <div className="flex items-center gap-2.5 min-w-0 text-xs">
                <span className="text-zinc-500 font-medium truncate hidden sm:inline">
                  {workspace ? workspace.name : "Workspace"}
                </span>
                {selectedRun && (
                  <>
                    <span className="text-zinc-700 hidden sm:inline">/</span>
                    <span className="font-semibold text-zinc-100 truncate">
                      {selectedRun.extracted_json.companyName || selectedRun.subject || "Deal"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded border shrink-0 ${
                        statusMeta(selectedRun.status).badge
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          statusMeta(selectedRun.status).dot
                        }`}
                      />
                      {statusMeta(selectedRun.status).label}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveView("new")}
                  className="bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 border border-white/[0.10] text-xs font-medium px-3 py-1.5 rounded-md transition cursor-pointer"
                >
                  Upload PDF
                </button>
                {selectedRun && (
                  <button
                    type="button"
                    disabled={syncingRunId === selectedRun.id}
                    onClick={() => handleSyncRun(selectedRun.id)}
                    className="obsidian-btn-metallic disabled:opacity-50 text-zinc-100 text-xs font-medium px-3.5 py-1.5 rounded-md transition cursor-pointer"
                  >
                    {syncingRunId === selectedRun.id
                      ? "Syncing..."
                      : selectedRun.sync_state === "PARTIAL" || selectedRun.sync_state === "FAILED"
                        ? "Retry Sync"
                        : selectedRun.sync_state === "SYNCED"
                          ? "Synced (Re-check)"
                          : "Sync to Sheet & Gmail"}
                  </button>
                )}
              </div>
            </header>

            {/* Scrollable Detail Content */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {inboxNotice && (
                <div className="text-xs text-emerald-200 bg-[#0E2920] border border-[#1A4D3B] rounded-lg px-4 py-2.5 flex items-center justify-between gap-2">
                  <span>{inboxNotice}</span>
                  <button
                    type="button"
                    onClick={() => setInboxNotice("")}
                    className="text-emerald-300 hover:text-white font-medium cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {syncNotice && (
                <div className="text-xs text-emerald-200 bg-[#0E2920] border border-[#1A4D3B] rounded-lg px-4 py-2.5">
                  {syncNotice}
                </div>
              )}

              {error && (
                <div className="text-xs text-red-200 bg-[#2A1215] border border-[#6B242C] rounded-lg px-4 py-2.5">
                  {error}
                </div>
              )}

              {!selectedRun ? (
                <div className="border border-dashed border-white/[0.12] rounded-xl p-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-zinc-200">No deals selected</p>
                  <p className="text-xs text-zinc-500">
                    Click <strong>+ New Deal</strong> to test an email or PDF, or click{" "}
                    <strong>Check now</strong> on your Gmail label.
                  </p>
                </div>
              ) : (
                <>
                  {selectedRun.status === "BLOCKED" && (
                    <div className="rounded-xl bg-[#2A1215] border border-[#6B242C] px-4 py-3 flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 max-w-2xl">
                        <p className="text-[13px] font-semibold text-red-200">
                          Blocked before writing to Google Sheets
                        </p>
                        <p className="text-xs text-red-300/90 leading-relaxed">
                          {selectedRun.verification_flags[0]?.message ||
                            "An extracted number or claim did not match the original email."}{" "}
                          Your Sheet stayed clean, and a safe reply draft was staged for review.
                        </p>
                      </div>
                      <span className="font-mono text-[10px] bg-red-500/20 text-red-200 border border-red-400/30 px-2 py-0.5 rounded shrink-0">
                        Sheets Skipped
                      </span>
                    </div>
                  )}

                  {selectedRun.status === "NEEDS_HUMAN_CHECK" && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-3 space-y-1">
                      <p className="text-[13px] font-semibold text-amber-200">
                        Missing details flagged for manager check
                      </p>
                      <p className="text-xs text-amber-300/90 leading-relaxed">
                        {selectedRun.verification_flags[0]?.message ||
                          "One or more fields were not stated in the original message."}{" "}
                        Fill in the amber blanks in the draft below before sending.
                      </p>
                    </div>
                  )}

                  {selectedRun.last_sync_error && (
                    <div className="rounded-xl bg-[#2A1215] border border-[#6B242C] px-4 py-2.5 text-xs text-red-200">
                      <strong>Last sync issue:</strong> {selectedRun.last_sync_error}
                    </div>
                  )}

                  {/* Deal Header + Sync Pills */}
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <h2 className="text-lg font-semibold text-zinc-100 tracking-tight">
                        {selectedRun.subject || "(No subject)"}
                      </h2>
                      <p className="text-xs text-zinc-500">
                        From{" "}
                        <span className="font-mono text-zinc-300">
                          {selectedRun.extracted_json.senderEmail ||
                            selectedRun.sender_hint ||
                            "Unknown sender"}
                        </span>
                        {" · "}
                        {selectedRun.created_at.slice(0, 16).replace("T", " ")} UTC
                        {selectedRun.source_filename ? ` · ${selectedRun.source_filename}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {selectedRun.status === "BLOCKED" ? (
                        <span className="font-mono bg-[#2B1317] text-red-300 border border-[#5B2129] px-2.5 py-1 rounded-md">
                          Sheet: Skipped
                        </span>
                      ) : selectedRun.sheet_row_range ? (
                        <span className="font-mono bg-[#0E2920] text-emerald-300 border border-[#1A4D3B] px-2.5 py-1 rounded-md">
                          Sheet: {selectedRun.sheet_row_range}
                        </span>
                      ) : (
                        <span className="font-mono bg-white/[0.04] text-zinc-400 border border-white/[0.09] px-2.5 py-1 rounded-md">
                          Sheet: Pending
                        </span>
                      )}

                      {selectedRun.gmail_draft_id ? (
                        <a
                          href="https://mail.google.com/mail/u/0/#drafts"
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono bg-[#0E2920] hover:bg-[#14392C] text-emerald-300 border border-[#1A4D3B] px-2.5 py-1 rounded-md transition"
                        >
                          Gmail Draft Saved ↗
                        </a>
                      ) : (
                        <span className="font-mono bg-white/[0.04] text-zinc-400 border border-white/[0.09] px-2.5 py-1 rounded-md">
                          Draft: Pending
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Two-Column Ground Truth vs Checked Signals */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
                    <div className="rounded-xl border border-white/[0.09] bg-[#101319] flex flex-col overflow-hidden">
                      <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/[0.07] flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                        <span>Original Message</span>
                        <span>{channelLabel(selectedRun.source_channel)}</span>
                      </div>
                      <pre className="p-4 whitespace-pre-wrap font-mono text-xs leading-relaxed text-zinc-300 flex-1 max-h-72 overflow-y-auto">
                        {selectedRun.raw_text}
                      </pre>
                    </div>

                    <div className="rounded-xl border border-white/[0.09] bg-[#101319] flex flex-col overflow-hidden">
                      <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/[0.07] flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                        <span>
                          Checked Against Original ({matchedFieldCount}/{selectedFieldRows.length})
                        </span>
                        <span className={flaggedFieldCount > 0 ? "text-red-400" : "text-emerald-400"}>
                          {flaggedFieldCount > 0 ? `${flaggedFieldCount} flagged` : "All matched"}
                        </span>
                      </div>

                      <div className="divide-y divide-white/[0.06] flex-1">
                        {selectedFieldRows.map((row) => (
                          <div
                            key={row.label}
                            className={`px-4 py-2.5 flex items-center justify-between gap-3 ${
                              row.status === "flagged" ? "bg-[#2A1215]/70" : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="block text-[10px] text-zinc-500">{row.label}</span>
                              <span
                                className={`block text-[13px] truncate ${
                                  row.mono ? "font-mono" : ""
                                } ${
                                  row.status === "flagged"
                                    ? "font-semibold text-red-300"
                                    : row.value
                                      ? "font-medium text-zinc-100"
                                      : "text-zinc-600"
                                }`}
                              >
                                {row.value || "Not stated in message"}
                              </span>
                            </div>

                            <span
                              className={`font-mono text-[10px] font-medium px-2 py-0.5 rounded border shrink-0 ${
                                row.status === "flagged"
                                  ? "bg-[#2B1317] text-red-300 border-[#5B2129]"
                                  : row.status === "matched"
                                    ? "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]"
                                    : "bg-white/[0.04] text-zinc-500 border-white/[0.08]"
                              }`}
                            >
                              {row.status === "flagged"
                                ? "Not in source"
                                : row.status === "matched"
                                  ? "Matched"
                                  : "Missing"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Staged Gmail Draft */}
                  <DraftPreviewCard
                    to={
                      selectedRun.verification_flags.some((f) => f.field === "senderEmail")
                        ? null
                        : selectedRun.extracted_json.senderEmail
                    }
                    subject={selectedRun.draft_reply_subject}
                    body={selectedRun.draft_reply_body}
                    threaded={Boolean(selectedRun.gmail_thread_id)}
                    gmailDraftId={selectedRun.gmail_draft_id}
                  />

                  {/* Plain-English Activity History + Collapsible Technical Details */}
                  <div className="rounded-xl border border-white/[0.09] bg-[#101319] overflow-hidden">
                    <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-200">
                        Activity History ({sortedSyncEvents.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowTechnical((v) => !v)}
                        className="text-[11px] font-medium text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {showTechnical ? "Hide technical details" : "Show technical details"}
                      </button>
                    </div>

                    {showTechnical && (
                      <div className="px-4 py-2.5 bg-[#07090D] text-zinc-400 font-mono text-[11px] flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-white/[0.07]">
                        <span>idempotency_key: {selectedRun.idempotency_key.slice(0, 16)}</span>
                        <span>status: {selectedRun.status}</span>
                        <span>sync_state: {selectedRun.sync_state}</span>
                        <span>ai: {geminiConfigured ? "gemini-flash" : "deterministic"}</span>
                        <span>security: postgres-rls</span>
                        {selectedRun.gmail_draft_id && (
                          <span>draft_id: {selectedRun.gmail_draft_id}</span>
                        )}
                      </div>
                    )}

                    {sortedSyncEvents.length === 0 ? (
                      <p className="px-4 py-4 text-xs text-zinc-500">
                        Not synced yet. Click <strong>Sync to Sheet &amp; Gmail</strong> above.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/[0.06] max-h-56 overflow-y-auto">
                        {sortedSyncEvents.map((ev) => (
                          <div
                            key={ev.id}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  ev.status === "SUCCESS"
                                    ? "bg-emerald-400"
                                    : ev.status === "FAILED" || ev.status === "SKIPPED_BLOCKED"
                                      ? "bg-red-400"
                                      : "bg-zinc-500"
                                }`}
                              />
                              <span className="text-zinc-200 font-medium">
                                {humanSyncEvent(ev)}
                              </span>
                              {showTechnical && (
                                <span className="font-mono text-[11px] text-zinc-500">
                                  [{ev.status} · {ev.target}] {ev.detail}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                              {ev.created_at.slice(0, 16).replace("T", " ")} UTC
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </main>
        </div>
      )}

      {/* 3. VIEW: NEW DEAL & PDF UPLOAD */}
      {activeView === "new" && (
        <main className="flex-1 bg-[#0A0C10] overflow-y-auto">
          <div className="max-w-6xl mx-auto px-6 py-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-semibold text-zinc-100 tracking-tight">
                  New Deal Check or PDF Brief
                </h1>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Paste an inbound brand email or upload a PDF brief to verify every term against
                  the original text.
                </p>
              </div>

              <div className="inline-flex bg-[#12151C] border border-white/[0.08] p-0.5 rounded-lg gap-0.5">
                {PLAYBOOK_LIST.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => switchPlaybook(pb.id)}
                    className={`text-xs font-medium px-3 py-1.5 rounded-md transition cursor-pointer ${
                      playbook === pb.id
                        ? "bg-[#1F242F] text-white"
                        : "text-zinc-500 hover:text-zinc-200"
                    }`}
                  >
                    {pb.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="text-xs text-red-200 bg-[#2A1215] border border-[#6B242C] rounded-lg px-4 py-2.5">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <section className="lg:col-span-6 bg-[#101319] border border-white/[0.09] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {currentPlaybook.samples.map((s, idx) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => loadSample(idx)}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border transition cursor-pointer ${
                        activeSampleIdx === idx
                          ? "bg-white text-[#050608] border-white"
                          : "bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border-white/[0.09]"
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
                      <label className="block text-[11px] font-medium text-zinc-400">Source</label>
                      <select
                        value={sourceChannel}
                        onChange={(e) => setSourceChannel(e.target.value as SourceChannel)}
                        className="w-full text-xs bg-[#0B0D12] border border-white/[0.10] rounded-lg px-3 py-2 text-zinc-100"
                      >
                        <option value="email">Email</option>
                        <option value="web_form">Web Form</option>
                        <option value="pdf_text">PDF Brief Text</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-zinc-400">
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
                        placeholder="Name <email@brand.com>"
                        className="w-full text-xs bg-[#0B0D12] border border-white/[0.10] rounded-lg px-3 py-2 text-zinc-100"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-400">Subject</label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setCandidateOverride(undefined);
                        setActiveSampleIdx(null);
                      }}
                      className="w-full text-xs bg-[#0B0D12] border border-white/[0.10] rounded-lg px-3 py-2 text-zinc-100"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-400">
                      Original Message
                    </label>
                    <textarea
                      required
                      rows={6}
                      value={rawText}
                      onChange={(e) => {
                        setRawText(e.target.value);
                        setCandidateOverride(undefined);
                        setActiveSampleIdx(null);
                      }}
                      className="w-full text-xs leading-relaxed bg-[#0B0D12] border border-white/[0.10] rounded-lg px-3 py-2.5 font-mono text-zinc-200"
                    />
                  </div>

                  {candidateOverride && (
                    <div className="text-xs bg-[#2A1215] border border-[#6B242C] text-red-200 rounded-lg px-3 py-2">
                      Test mode: Simulated wrong AI rate ({candidateOverride.budgetAmount}) attached
                      so you can watch the check stop it before Sheets.
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-white hover:bg-zinc-200 disabled:opacity-50 text-[#050608] text-xs font-semibold py-2.5 rounded-lg transition cursor-pointer"
                  >
                    {submitting ? "Checking against source..." : "Verify & Save Deal"}
                  </button>
                </form>

                {/* PDF Upload */}
                <form
                  onSubmit={handlePdfUpload}
                  className="border-t border-white/[0.08] pt-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-200">Upload PDF Brief (max 5 MB)</span>
                    <span className="text-[11px] text-zinc-500">Text-based PDFs</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 bg-[#0B0D12] border border-dashed border-white/[0.16] rounded-lg p-2.5">
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                      className="text-xs text-zinc-400 file:mr-3 file:py-1 file:px-2.5 file:rounded file:border file:border-white/[0.14] file:text-xs file:font-medium file:bg-[#181C24] file:text-zinc-200 flex-1 min-w-[180px]"
                    />
                    <button
                      type="submit"
                      disabled={pdfUploading || !pdfFile}
                      className="obsidian-btn-metallic disabled:opacity-40 text-zinc-100 text-xs font-medium px-3.5 py-1.5 rounded-md transition cursor-pointer"
                    >
                      {pdfUploading ? "Reading PDF..." : "Verify PDF"}
                    </button>
                  </div>
                </form>
              </section>

              <section className="lg:col-span-6 bg-[#101319] border border-white/[0.09] rounded-xl p-5 min-h-[440px] flex flex-col">
                {!latestResult ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 border border-dashed border-white/[0.10] rounded-lg bg-[#0B0D12] space-y-1.5">
                    <p className="text-sm font-semibold text-zinc-200">Ready to check a deal</p>
                    <p className="text-xs text-zinc-500 max-w-xs leading-relaxed">
                      Submit a message or PDF on the left to inspect every checked field and preview
                      the staged Gmail draft.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded border ${
                          statusMeta(latestResult.result.overallStatus).badge
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            statusMeta(latestResult.result.overallStatus).dot
                          }`}
                        />
                        {statusMeta(latestResult.result.overallStatus).label}
                      </span>
                      <span className="text-xs text-zinc-500">
                        {latestResult.saved
                          ? latestResult.deduplicated
                            ? "Already saved earlier (duplicate prevented)"
                            : "Saved to workspace"
                          : "Checked locally"}
                      </span>
                    </div>

                    <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-lg overflow-hidden">
                      {[
                        { k: currentPlaybook.fieldLabels.company, v: latestResult.result.extracted.companyName, f: "companyName" },
                        { k: "Contact", v: latestResult.result.extracted.senderName, f: "senderName" },
                        { k: "Reply Email", v: latestResult.result.extracted.senderEmail, f: "senderEmail" },
                        { k: currentPlaybook.fieldLabels.budget, v: latestResult.result.extracted.budgetAmount, f: "budgetAmount" },
                        { k: currentPlaybook.fieldLabels.deadline, v: latestResult.result.extracted.deadlineDate, f: "deadlineDate" },
                      ].map((row) => {
                        const flagged = latestResult.result.flags.some((fl) => fl.field === row.f);
                        return (
                          <div
                            key={row.k}
                            className={`px-3.5 py-2 flex items-center justify-between gap-2 text-xs ${
                              flagged ? "bg-[#2A1215]/70" : "bg-[#0B0D12]"
                            }`}
                          >
                            <span className="text-zinc-500">{row.k}</span>
                            <span
                              className={`font-medium truncate ${
                                flagged
                                  ? "text-red-300 font-semibold"
                                  : row.v
                                    ? "text-zinc-100"
                                    : "text-zinc-600"
                              }`}
                            >
                              {row.v || "Not stated"}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {latestResult.result.flags.length > 0 && (
                      <div className="space-y-1.5">
                        {latestResult.result.flags.map((f, i) => (
                          <div
                            key={`${f.code}-${i}`}
                            className="text-xs bg-[#2A1215] border border-[#6B242C] rounded-lg px-3 py-2 text-red-200"
                          >
                            {f.message}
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
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={syncingRunId === latestResult.runId}
                          onClick={() => handleSyncRun(latestResult.runId!)}
                          className="bg-white hover:bg-zinc-200 disabled:opacity-50 text-[#050608] text-xs font-semibold px-3.5 py-2 rounded-md cursor-pointer"
                        >
                          {syncingRunId === latestResult.runId
                            ? "Syncing..."
                            : "Sync to Sheet & Gmail Draft"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRunId(latestResult.runId!);
                            setActiveView("inbox");
                          }}
                          className="obsidian-btn-metallic text-zinc-100 text-xs font-medium px-3.5 py-2 rounded-md cursor-pointer"
                        >
                          Open in Deals
                        </button>
                      </div>
                    )}

                    {syncNotice && (
                      <div className="text-xs bg-[#0E2920] border border-[#1A4D3B] text-emerald-200 rounded-lg px-3 py-2">
                        {syncNotice}
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        </main>
      )}

      {/* 4. VIEW: CONNECTIONS & WEBHOOK KEYS */}
      {activeView === "connections" && (
        <main className="flex-1 bg-[#0A0C10] overflow-y-auto">
          <div className="max-w-4xl mx-auto px-6 py-6 space-y-5">
            <div>
              <h1 className="text-lg font-semibold text-zinc-100 tracking-tight">
                Connections &amp; Integrations
              </h1>
              <p className="text-xs text-zinc-500 mt-0.5">
                Where brand deal threads come from and where verified rows and drafts are staged.
              </p>
            </div>

            {error && (
              <div className="text-xs text-red-200 bg-[#2A1215] border border-[#6B242C] rounded-lg px-4 py-2.5">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-[#101319] border border-white/[0.09] rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">Gmail &amp; Sheets</span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                      googleLiveReady
                        ? "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]"
                        : "bg-white/[0.05] text-zinc-400 border-white/[0.09]"
                    }`}
                  >
                    {googleLiveReady ? "Connected" : "Dry-Run"}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Watches label <code className="font-mono text-zinc-200">{gmailIntakeLabel}</code>{" "}
                  and stages drafts only.
                </p>
              </div>

              <div className="bg-[#101319] border border-white/[0.09] rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">Extraction Engine</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded border bg-[#0E2920] text-emerald-300 border-[#1A4D3B]">
                    {geminiConfigured ? "Gemini Flash" : "Rule Engine"}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Every extracted figure is checked word-for-word against the original email.
                </p>
              </div>

              <div className="bg-[#101319] border border-white/[0.09] rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">Workspace Isolation</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded border bg-[#0E2920] text-emerald-300 border-[#1A4D3B]">
                    Private RLS
                  </span>
                </div>
                <p className="text-xs text-zinc-400 truncate">
                  Signed in as <span className="font-mono text-zinc-200">{userEmail || "local"}</span>.
                </p>
              </div>
            </div>

            {supabaseConfigured && (
              <section className="bg-[#101319] border border-white/[0.09] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-100">
                      Inbound Form &amp; Webhook Keys
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Connect Tally, Typeform, or website inquiry forms to{" "}
                      <code className="font-mono text-zinc-300">POST /api/webhook/intake</code>.
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                      serviceRoleConfigured
                        ? "bg-[#0E2920] text-emerald-300 border-[#1A4D3B]"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {serviceRoleConfigured ? "Ready" : "Needs Server Key"}
                  </span>
                </div>

                <form onSubmit={handleCreateWebhookKey} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newKeyLabel}
                    onChange={(e) => setNewKeyLabel(e.target.value)}
                    placeholder="Connection label"
                    className="flex-1 min-w-[220px] text-xs bg-[#0B0D12] border border-white/[0.10] rounded-lg px-3 py-2 text-zinc-100"
                  />
                  <button
                    type="submit"
                    disabled={creatingKey}
                    className="bg-white hover:bg-zinc-200 disabled:opacity-50 text-[#050608] text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer"
                  >
                    {creatingKey ? "Creating..." : "Create Key"}
                  </button>
                </form>

                {revealedSecret && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3.5 text-xs space-y-2">
                    <p className="font-semibold text-amber-200">
                      Copy your key now (shown once for security):
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="bg-[#0B0D12] border border-amber-500/30 text-amber-100 px-2.5 py-1.5 rounded font-mono text-[11px] break-all flex-1">
                        {revealedSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(revealedSecret);
                          setCopiedSecret(true);
                        }}
                        className="bg-amber-400 hover:bg-amber-300 text-[#050608] text-xs font-semibold px-3 py-1.5 rounded cursor-pointer"
                      >
                        {copiedSecret ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}

                {webhookKeys.length === 0 ? (
                  <p className="text-xs text-zinc-500">No webhook keys created yet.</p>
                ) : (
                  <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-lg overflow-hidden">
                    {webhookKeys.map((k) => (
                      <div
                        key={k.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs bg-[#0B0D12]"
                      >
                        <div>
                          <span className="font-semibold text-zinc-100">{k.label}</span>{" "}
                          <code className="font-mono text-[11px] text-zinc-500 ml-1">
                            {k.key_prefix}...
                          </code>
                          <p className="text-[11px] text-zinc-500 mt-0.5">
                            Created {k.created_at.slice(0, 10)} ·{" "}
                            {k.last_used_at
                              ? `Last used ${k.last_used_at.slice(0, 16).replace("T", " ")} UTC`
                              : "Never used"}
                          </p>
                        </div>
                        {k.revoked_at ? (
                          <span className="text-[10px] font-mono text-red-300 bg-[#2B1317] border border-[#5B2129] px-2 py-0.5 rounded">
                            Revoked
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRevokeWebhookKey(k.id)}
                            className="text-[11px] font-medium text-red-300 hover:bg-[#2B1317] border border-[#5B2129] px-2.5 py-1 rounded cursor-pointer"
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
        </main>
      )}
    </div>
  );
}
