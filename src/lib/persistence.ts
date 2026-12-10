import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ExtractedFields,
  IntakeInput,
  PlaybookId,
  VerificationFlag,
  VerifiedIntakeResult,
} from "./schemas";

export interface WorkspaceRecord {
  id: string;
  owner_user_id: string;
  name: string;
  created_at: string;
}

export interface PersistedIntakeRun {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  idempotency_key: string;
  source_channel: IntakeInput["sourceChannel"];
  playbook?: PlaybookId;
  subject: string;
  sender_hint: string;
  raw_text: string;
  extracted_json: ExtractedFields;
  status: VerifiedIntakeResult["overallStatus"];
  sync_state: "PENDING" | "PARTIAL" | "SYNCED" | "FAILED";
  draft_reply_subject: string;
  draft_reply_body: string;
  source_filename?: string | null;
  gmail_message_id?: string | null;
  gmail_thread_id?: string | null;
  sheet_row_range?: string | null;
  sheet_synced_at?: string | null;
  gmail_draft_id?: string | null;
  gmail_drafted_at?: string | null;
  last_sync_error?: string | null;
  created_at: string;
  verification_flags: Array<{
    id: string;
    code: VerificationFlag["code"];
    severity: VerificationFlag["severity"];
    field: string;
    message: string;
  }>;
  sync_events?: Array<{
    id: string;
    target: "google_sheets" | "gmail_draft";
    mode: "live" | "dry_run";
    status: "SUCCESS" | "SKIPPED_ALREADY_SYNCED" | "SKIPPED_BLOCKED" | "FAILED";
    external_ref: string | null;
    detail: string;
    created_at: string;
  }>;
}

export function buildWorkspaceName(email: string | null): string {
  if (!email || !email.includes("@")) return "My Operations Workspace";
  const prefix = email.split("@")[0].replace(/[^a-zA-Z0-9._-]/g, "");
  return prefix ? `${prefix}'s Ops Workspace` : "My Operations Workspace";
}

export function buildIntakeRunInsertRow(params: {
  workspaceId: string;
  ownerUserId: string;
  input: IntakeInput;
  verified: VerifiedIntakeResult;
  sourceFilename?: string | null;
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
}) {
  return {
    workspace_id: params.workspaceId,
    owner_user_id: params.ownerUserId,
    idempotency_key: params.verified.idempotencyKey,
    source_channel: params.input.sourceChannel,
    subject: params.input.subject,
    sender_hint: params.input.senderHint,
    raw_text: params.input.rawText,
    extracted_json: params.verified.extracted,
    status: params.verified.overallStatus,
    sync_state: "PENDING" as const,
    draft_reply_subject: params.verified.safeReplyDraft.subject,
    draft_reply_body: params.verified.safeReplyDraft.body,
    ...(params.sourceFilename ? { source_filename: params.sourceFilename } : {}),
    ...(params.gmailMessageId ? { gmail_message_id: params.gmailMessageId } : {}),
    ...(params.gmailThreadId ? { gmail_thread_id: params.gmailThreadId } : {}),
    ...(params.input.playbook && params.input.playbook !== "b2b_quotes"
      ? { playbook: params.input.playbook }
      : {}),
  };
}

export function buildFlagInsertRows(params: {
  runId: string;
  workspaceId: string;
  ownerUserId: string;
  flags: VerificationFlag[];
}) {
  return params.flags.map((f) => ({
    run_id: params.runId,
    workspace_id: params.workspaceId,
    owner_user_id: params.ownerUserId,
    code: f.code,
    severity: f.severity,
    field: f.field,
    message: f.message,
  }));
}

export async function ensureDefaultWorkspace(
  supabase: SupabaseClient,
  ownerUserId: string,
  email: string | null
): Promise<WorkspaceRecord> {
  const { data: existing, error: selectErr } = await supabase
    .from("workspaces")
    .select("id, owner_user_id, name, created_at")
    .eq("owner_user_id", ownerUserId)
    .order("created_at", { ascending: true })
    .limit(1);

  if (selectErr) {
    throw new Error(`Failed to load workspace: ${selectErr.message}`);
  }
  if (existing && existing.length > 0) {
    return existing[0] as WorkspaceRecord;
  }

  const { data: created, error: insertErr } = await supabase
    .from("workspaces")
    .insert({
      owner_user_id: ownerUserId,
      name: buildWorkspaceName(email),
    })
    .select("id, owner_user_id, name, created_at")
    .single();

  if (insertErr || !created) {
    throw new Error(`Failed to create default workspace: ${insertErr?.message || "unknown error"}`);
  }
  return created as WorkspaceRecord;
}

export async function saveVerifiedIntakeRun(
  supabase: SupabaseClient,
  params: {
    workspaceId: string;
    ownerUserId: string;
    input: IntakeInput;
    verified: VerifiedIntakeResult;
    sourceFilename?: string | null;
    gmailMessageId?: string | null;
    gmailThreadId?: string | null;
  }
): Promise<{ runId: string; deduplicated: boolean }> {
  // Check gmail_message_id first if present so identical Gmail messages never duplicate
  if (params.gmailMessageId) {
    const { data: existingGmail } = await supabase
      .from("intake_runs")
      .select("id")
      .eq("workspace_id", params.workspaceId)
      .eq("gmail_message_id", params.gmailMessageId)
      .limit(1);
    if (existingGmail && existingGmail.length > 0) {
      return { runId: String(existingGmail[0].id), deduplicated: true };
    }
  }

  // Check idempotency key first so retries cleanly return the original run without duplicate flags
  const { data: existing, error: lookupErr } = await supabase
    .from("intake_runs")
    .select("id")
    .eq("workspace_id", params.workspaceId)
    .eq("idempotency_key", params.verified.idempotencyKey)
    .limit(1);

  if (lookupErr) {
    throw new Error(`Failed to check idempotency key: ${lookupErr.message}`);
  }
  if (existing && existing.length > 0) {
    return { runId: String(existing[0].id), deduplicated: true };
  }

  const runRow = buildIntakeRunInsertRow(params);
  const { data: insertedRun, error: insertRunErr } = await supabase
    .from("intake_runs")
    .insert(runRow)
    .select("id")
    .single();

  if (insertRunErr || !insertedRun) {
    // Handle race condition on unique (workspace_id, idempotency_key)
    if (insertRunErr?.code === "23505") {
      const { data: raced } = await supabase
        .from("intake_runs")
        .select("id")
        .eq("workspace_id", params.workspaceId)
        .eq("idempotency_key", params.verified.idempotencyKey)
        .single();
      if (raced?.id) {
        return { runId: String(raced.id), deduplicated: true };
      }
    }
    throw new Error(`Failed to save intake run: ${insertRunErr?.message || "unknown error"}`);
  }

  const runId = String(insertedRun.id);

  if (params.verified.flags.length > 0) {
    const flagRows = buildFlagInsertRows({
      runId,
      workspaceId: params.workspaceId,
      ownerUserId: params.ownerUserId,
      flags: params.verified.flags,
    });
    const { error: flagsErr } = await supabase.from("verification_flags").insert(flagRows);
    if (flagsErr) {
      throw new Error(`Saved intake run but failed to save flags: ${flagsErr.message}`);
    }
  }

  return { runId, deduplicated: false };
}

const RUN_SELECT_FIELDS_V3 =
  "id, workspace_id, owner_user_id, idempotency_key, source_channel, subject, sender_hint, raw_text, extracted_json, status, sync_state, draft_reply_subject, draft_reply_body, source_filename, gmail_message_id, gmail_thread_id, playbook, sheet_row_range, sheet_synced_at, gmail_draft_id, gmail_drafted_at, last_sync_error, created_at, verification_flags(id, code, severity, field, message), sync_events(id, target, mode, status, external_ref, detail, created_at)";

const RUN_SELECT_FIELDS_V2_FALLBACK =
  "id, workspace_id, owner_user_id, idempotency_key, source_channel, subject, sender_hint, raw_text, extracted_json, status, sync_state, draft_reply_subject, draft_reply_body, source_filename, sheet_row_range, sheet_synced_at, gmail_draft_id, gmail_drafted_at, last_sync_error, created_at, verification_flags(id, code, severity, field, message), sync_events(id, target, mode, status, external_ref, detail, created_at)";

export async function findExistingGmailMessageIds(
  supabase: SupabaseClient,
  workspaceId: string,
  messageIds: string[]
): Promise<Set<string>> {
  if (messageIds.length === 0) return new Set();
  const { data, error } = await supabase
    .from("intake_runs")
    .select("gmail_message_id")
    .eq("workspace_id", workspaceId)
    .in("gmail_message_id", messageIds);

  if (error) {
    throw new Error(
      `Failed to check existing Gmail message IDs (have you run 003_inbox_sync_schema.sql?): ${error.message}`
    );
  }
  return new Set(
    (data || [])
      .map((row) => row.gmail_message_id as string | null)
      .filter((id): id is string => Boolean(id))
  );
}

export async function listWorkspaceRuns(
  supabase: SupabaseClient,
  workspaceId: string,
  limit = 50
): Promise<PersistedIntakeRun[]> {
  const { data, error } = await supabase
    .from("intake_runs")
    .select(RUN_SELECT_FIELDS_V3)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (error.code === "42703" || error.message.includes("gmail_message_id")) {
      const retry = await supabase
        .from("intake_runs")
        .select(RUN_SELECT_FIELDS_V2_FALLBACK)
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (!retry.error) {
        return (retry.data || []) as unknown as PersistedIntakeRun[];
      }
    }
    throw new Error(`Failed to load saved intake runs: ${error.message}`);
  }
  return (data || []) as unknown as PersistedIntakeRun[];
}

export async function getIntakeRunById(
  supabase: SupabaseClient,
  runId: string
): Promise<PersistedIntakeRun | null> {
  const { data, error } = await supabase
    .from("intake_runs")
    .select(RUN_SELECT_FIELDS_V3)
    .eq("id", runId)
    .maybeSingle();

  if (error) {
    if (error.code === "42703" || error.message.includes("gmail_message_id")) {
      const retry = await supabase
        .from("intake_runs")
        .select(RUN_SELECT_FIELDS_V2_FALLBACK)
        .eq("id", runId)
        .maybeSingle();
      if (!retry.error) {
        return (retry.data as unknown as PersistedIntakeRun) || null;
      }
    }
    throw new Error(`Failed to load intake run: ${error.message}`);
  }
  return (data as unknown as PersistedIntakeRun) || null;
}
