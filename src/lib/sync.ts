import type { SupabaseClient } from "@supabase/supabase-js";
import {
  appendSheetRow,
  createGmailDraft,
  exchangeRefreshToken,
  getGoogleOAuthConfig,
  type GoogleOAuthConfig,
} from "./integrations/google";
import { getIntakeRunById, type PersistedIntakeRun } from "./persistence";

export type SyncTarget = "google_sheets" | "gmail_draft";
export type SyncMode = "live" | "dry_run";
export type SyncEventStatus =
  | "SUCCESS"
  | "SKIPPED_ALREADY_SYNCED"
  | "SKIPPED_BLOCKED"
  | "FAILED";

export interface SyncEventInput {
  run_id: string;
  workspace_id: string;
  owner_user_id: string;
  target: SyncTarget;
  mode: SyncMode;
  status: SyncEventStatus;
  external_ref: string | null;
  detail: string;
}

export interface SyncGateway {
  mode: SyncMode;
  sheetTab: string;
  appendSheet: (run: PersistedIntakeRun) => Promise<{ updatedRange: string }>;
  createDraft: (run: PersistedIntakeRun) => Promise<{ draftId: string }>;
}

export function createGoogleSyncGateway(cfg: GoogleOAuthConfig | null): SyncGateway {
  if (!cfg) {
    const tab = process.env.GOOGLE_SHEET_TAB?.trim() || "Intake";
    return {
      mode: "dry_run",
      sheetTab: tab,
      appendSheet: async (run) => ({
        updatedRange: `dry-run:${tab}!A1-${run.idempotency_key.slice(0, 6)}`,
      }),
      createDraft: async (run) => ({
        draftId: `dry-run:draft-${run.id.slice(0, 8)}`,
      }),
    };
  }

  let cachedTokenPromise: Promise<string> | null = null;
  const getToken = () => {
    if (!cachedTokenPromise) {
      cachedTokenPromise = exchangeRefreshToken(cfg);
    }
    return cachedTokenPromise;
  };

  return {
    mode: "live",
    sheetTab: cfg.sheetTab,
    appendSheet: async (run) => {
      const accessToken = await getToken();
      return appendSheetRow({
        accessToken,
        sheetId: cfg.sheetId,
        sheetTab: cfg.sheetTab,
        run,
      });
    },
    createDraft: async (run) => {
      const accessToken = await getToken();
      return createGmailDraft({
        accessToken,
        run,
      });
    },
  };
}

export interface SyncRunOutcome {
  syncState: "PENDING" | "PARTIAL" | "SYNCED" | "FAILED";
  sheetRowRange: string | null;
  sheetSyncedAt: string | null;
  gmailDraftId: string | null;
  gmailDraftedAt: string | null;
  lastSyncError: string | null;
  events: SyncEventInput[];
  mode: SyncMode;
}

function isAlreadySyncedRef(ref: string | null, mode: SyncMode): boolean {
  if (!ref) return false;
  // Never let an earlier dry-run placeholder block a real live Google sync
  if (mode === "live" && ref.startsWith("dry-run:")) return false;
  return true;
}

export async function executeSyncForRun(
  run: PersistedIntakeRun,
  gateway: SyncGateway = createGoogleSyncGateway(getGoogleOAuthConfig())
): Promise<SyncRunOutcome> {
  const now = new Date().toISOString();
  const events: SyncEventInput[] = [];
  const errors: string[] = [];

  let sheetRowRange = run.sheet_row_range ?? null;
  let sheetSyncedAt = run.sheet_synced_at ?? null;
  let gmailDraftId = run.gmail_draft_id ?? null;
  let gmailDraftedAt = run.gmail_drafted_at ?? null;

  let sheetFailed = false;
  let gmailFailed = false;

  // 1. Google Sheets target (hard-skip on BLOCKED)
  if (run.status === "BLOCKED") {
    events.push({
      run_id: run.id,
      workspace_id: run.workspace_id,
      owner_user_id: run.owner_user_id,
      target: "google_sheets",
      mode: gateway.mode,
      status: "SKIPPED_BLOCKED",
      external_ref: null,
      detail: "Hard-skipped Google Sheets append because run status is BLOCKED.",
    });
  } else if (isAlreadySyncedRef(sheetRowRange, gateway.mode)) {
    events.push({
      run_id: run.id,
      workspace_id: run.workspace_id,
      owner_user_id: run.owner_user_id,
      target: "google_sheets",
      mode: gateway.mode,
      status: "SKIPPED_ALREADY_SYNCED",
      external_ref: sheetRowRange,
      detail: `Already synced to ${sheetRowRange}.`,
    });
  } else {
    try {
      const { updatedRange } = await gateway.appendSheet(run);
      sheetRowRange = updatedRange;
      sheetSyncedAt = now;
      events.push({
        run_id: run.id,
        workspace_id: run.workspace_id,
        owner_user_id: run.owner_user_id,
        target: "google_sheets",
        mode: gateway.mode,
        status: "SUCCESS",
        external_ref: updatedRange,
        detail:
          gateway.mode === "dry_run"
            ? `Dry-run simulated Sheets append (${updatedRange}).`
            : `Appended row to ${updatedRange}.`,
      });
    } catch (err) {
      sheetFailed = true;
      const msg = err instanceof Error ? err.message : "Google Sheets sync failed";
      errors.push(msg);
      events.push({
        run_id: run.id,
        workspace_id: run.workspace_id,
        owner_user_id: run.owner_user_id,
        target: "google_sheets",
        mode: gateway.mode,
        status: "FAILED",
        external_ref: null,
        detail: msg,
      });
    }
  }

  // 2. Gmail Draft target (always draft-only, never send)
  if (isAlreadySyncedRef(gmailDraftId, gateway.mode)) {
    events.push({
      run_id: run.id,
      workspace_id: run.workspace_id,
      owner_user_id: run.owner_user_id,
      target: "gmail_draft",
      mode: gateway.mode,
      status: "SKIPPED_ALREADY_SYNCED",
      external_ref: gmailDraftId,
      detail: `Gmail draft already exists (${gmailDraftId}).`,
    });
  } else {
    try {
      const { draftId } = await gateway.createDraft(run);
      gmailDraftId = draftId;
      gmailDraftedAt = now;
      events.push({
        run_id: run.id,
        workspace_id: run.workspace_id,
        owner_user_id: run.owner_user_id,
        target: "gmail_draft",
        mode: gateway.mode,
        status: "SUCCESS",
        external_ref: draftId,
        detail:
          gateway.mode === "dry_run"
            ? `Dry-run simulated Gmail draft (${draftId}).`
            : `Created Gmail draft (${draftId}).`,
      });
    } catch (err) {
      gmailFailed = true;
      const msg = err instanceof Error ? err.message : "Gmail draft creation failed";
      errors.push(msg);
      events.push({
        run_id: run.id,
        workspace_id: run.workspace_id,
        owner_user_id: run.owner_user_id,
        target: "gmail_draft",
        mode: gateway.mode,
        status: "FAILED",
        external_ref: null,
        detail: msg,
      });
    }
  }

  const sheetDone = run.status === "BLOCKED" || isAlreadySyncedRef(sheetRowRange, gateway.mode);
  const gmailDone = isAlreadySyncedRef(gmailDraftId, gateway.mode);

  let syncState: SyncRunOutcome["syncState"] = "FAILED";
  if (!sheetFailed && !gmailFailed && sheetDone && gmailDone) {
    syncState = "SYNCED";
  } else if ((sheetDone || gmailDone) && (sheetFailed || gmailFailed)) {
    syncState = "PARTIAL";
  }

  return {
    syncState,
    sheetRowRange,
    sheetSyncedAt,
    gmailDraftId,
    gmailDraftedAt,
    lastSyncError: errors.length > 0 ? errors.join(" | ") : null,
    events,
    mode: gateway.mode,
  };
}

export async function syncIntakeRun(
  supabase: SupabaseClient,
  runId: string,
  gateway?: SyncGateway
): Promise<{ run: PersistedIntakeRun; outcome: SyncRunOutcome }> {
  const existing = await getIntakeRunById(supabase, runId);
  if (!existing) {
    throw new Error("Intake run not found.");
  }

  const outcome = await executeSyncForRun(existing, gateway);

  const { error: updateErr } = await supabase
    .from("intake_runs")
    .update({
      sync_state: outcome.syncState,
      sheet_row_range: outcome.sheetRowRange,
      sheet_synced_at: outcome.sheetSyncedAt,
      gmail_draft_id: outcome.gmailDraftId,
      gmail_drafted_at: outcome.gmailDraftedAt,
      last_sync_error: outcome.lastSyncError,
    })
    .eq("id", existing.id);

  if (updateErr) {
    throw new Error(`Failed to update run sync state: ${updateErr.message}`);
  }

  if (outcome.events.length > 0) {
    const { error: eventsErr } = await supabase.from("sync_events").insert(outcome.events);
    if (eventsErr) {
      throw new Error(`Updated run sync state but failed to log sync events: ${eventsErr.message}`);
    }
  }

  const updated = (await getIntakeRunById(supabase, existing.id)) || {
    ...existing,
    sync_state: outcome.syncState,
    sheet_row_range: outcome.sheetRowRange,
    sheet_synced_at: outcome.sheetSyncedAt,
    gmail_draft_id: outcome.gmailDraftId,
    gmail_drafted_at: outcome.gmailDraftedAt,
    last_sync_error: outcome.lastSyncError,
  };

  return { run: updated, outcome };
}
