import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const WEBHOOK_KEY_PREFIX = "oii_wh_";

export interface WebhookKeyRecord {
  id: string;
  workspace_id: string;
  label: string;
  key_prefix: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export function hashWebhookKey(rawKey: string): string {
  return createHash("sha256").update(rawKey.trim(), "utf8").digest("hex");
}

export function isValidWebhookKeyFormat(rawKey: string | null | undefined): rawKey is string {
  if (!rawKey) return false;
  const trimmed = rawKey.trim();
  return trimmed.startsWith(WEBHOOK_KEY_PREFIX) && trimmed.length >= WEBHOOK_KEY_PREFIX.length + 16;
}

export function generateWebhookKey(): {
  plaintext: string;
  prefix: string;
  hash: string;
} {
  const randomHex = randomBytes(24).toString("hex");
  const plaintext = `${WEBHOOK_KEY_PREFIX}${randomHex}`;
  return {
    plaintext,
    prefix: plaintext.slice(0, 15),
    hash: hashWebhookKey(plaintext),
  };
}

export async function listWorkspaceWebhookKeys(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<WebhookKeyRecord[]> {
  const { data, error } = await supabase
    .from("workspace_webhook_keys")
    .select("id, workspace_id, label, key_prefix, revoked_at, last_used_at, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to load webhook keys: ${error.message}`);
  }
  return (data || []) as WebhookKeyRecord[];
}

export async function createWorkspaceWebhookKey(
  supabase: SupabaseClient,
  params: { workspaceId: string; ownerUserId: string; label?: string }
): Promise<{ record: WebhookKeyRecord; plaintextSecret: string }> {
  const generated = generateWebhookKey();
  const cleanLabel = (params.label || "Default Inbound Webhook").trim().slice(0, 80) || "Default Inbound Webhook";

  const { data, error } = await supabase
    .from("workspace_webhook_keys")
    .insert({
      workspace_id: params.workspaceId,
      owner_user_id: params.ownerUserId,
      label: cleanLabel,
      key_prefix: generated.prefix,
      key_hash: generated.hash,
    })
    .select("id, workspace_id, label, key_prefix, revoked_at, last_used_at, created_at")
    .single();

  if (error || !data) {
    throw new Error(`Failed to create webhook key: ${error?.message || "unknown error"}`);
  }

  return {
    record: data as WebhookKeyRecord,
    plaintextSecret: generated.plaintext,
  };
}

export async function revokeWorkspaceWebhookKey(
  supabase: SupabaseClient,
  params: { keyId: string; workspaceId: string }
): Promise<void> {
  const { error } = await supabase
    .from("workspace_webhook_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", params.keyId)
    .eq("workspace_id", params.workspaceId);

  if (error) {
    throw new Error(`Failed to revoke webhook key: ${error.message}`);
  }
}

export async function lookupActiveWebhookKey(
  adminSupabase: SupabaseClient,
  rawKey: string
): Promise<{ id: string; workspaceId: string; ownerUserId: string } | null> {
  if (!isValidWebhookKeyFormat(rawKey)) return null;

  const keyHash = hashWebhookKey(rawKey);
  const { data, error } = await adminSupabase
    .from("workspace_webhook_keys")
    .select("id, workspace_id, owner_user_id")
    .eq("key_hash", keyHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (error) {
    throw new Error(`Webhook key lookup failed: ${error.message}`);
  }
  if (!data) {
    return null;
  }

  // Best-effort last_used_at update; do not block ingestion if timestamp write fails
  await adminSupabase
    .from("workspace_webhook_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id);

  return {
    id: String(data.id),
    workspaceId: String(data.workspace_id),
    ownerUserId: String(data.owner_user_id),
  };
}
