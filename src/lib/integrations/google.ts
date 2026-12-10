import type { PersistedIntakeRun } from "@/lib/persistence";

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  sheetId: string;
  sheetTab: string;
}

export type FetchLike = typeof fetch;

export function getMissingGoogleEnvKeys(): string[] {
  const required = [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
    "GOOGLE_SHEET_ID",
  ] as const;

  return required.filter((name) => {
    const val = process.env[name]?.trim();
    return !val || val.includes("YOUR_GOOGLE_");
  });
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig | null {
  if (getMissingGoogleEnvKeys().length > 0) {
    return null;
  }

  return {
    clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN!.trim(),
    sheetId: process.env.GOOGLE_SHEET_ID!.trim(),
    sheetTab: process.env.GOOGLE_SHEET_TAB?.trim() || "Intake",
  };
}

export function stripHeaderCrlf(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export function buildRawGmailDraftMessage(params: {
  to: string | null;
  subject: string;
  body: string;
}): string {
  const headers: string[] = [];
  const cleanTo = params.to ? stripHeaderCrlf(params.to) : "";
  if (cleanTo) {
    headers.push(`To: ${cleanTo}`);
  }
  headers.push(`Subject: ${stripHeaderCrlf(params.subject || "Intake Follow-up")}`);
  headers.push("MIME-Version: 1.0");
  headers.push('Content-Type: text/plain; charset="UTF-8"');

  const rfc2822 = `${headers.join("\r\n")}\r\n\r\n${params.body}`;
  return Buffer.from(rfc2822, "utf8").toString("base64url");
}

export function buildSheetRowValues(run: PersistedIntakeRun): string[] {
  const e = run.extracted_json;
  return [
    run.created_at,
    run.idempotency_key,
    run.source_channel,
    run.status,
    e.companyName ?? "",
    e.senderName ?? "",
    e.senderEmail ?? "",
    e.budgetAmount ?? "",
    e.deadlineDate ?? "",
    e.summary ?? "",
  ];
}

export async function exchangeRefreshToken(
  cfg: GoogleOAuthConfig,
  fetchImpl: FetchLike = fetch
): Promise<string> {
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: cfg.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(
      `Google OAuth token exchange failed (${res.status}): ${data.error_description || data.error || "missing access_token"}`
    );
  }

  return data.access_token;
}

export async function appendSheetRow(
  params: {
    accessToken: string;
    sheetId: string;
    sheetTab: string;
    run: PersistedIntakeRun;
  },
  fetchImpl: FetchLike = fetch
): Promise<{ updatedRange: string }> {
  const escapedTab = params.sheetTab.replace(/'/g, "''");
  const range = `'${escapedTab}'!A:J`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    params.sheetId
  )}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;

  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      majorDimension: "ROWS",
      values: [buildSheetRowValues(params.run)],
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    updates?: { updatedRange?: string };
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(
      `Google Sheets append failed (${res.status}): ${data.error?.message || "unknown error"}`
    );
  }

  return {
    updatedRange: data.updates?.updatedRange || `${params.sheetTab}!appended`,
  };
}

export function getGmailIntakeLabel(): string {
  return process.env.GMAIL_INTAKE_LABEL?.trim() || "Ops-Intake";
}

export async function createGmailDraft(
  params: {
    accessToken: string;
    run: PersistedIntakeRun;
  },
  fetchImpl: FetchLike = fetch
): Promise<{ draftId: string }> {
  const hasEmailFlag = params.run.verification_flags.some((f) => f.field === "senderEmail");
  const raw = buildRawGmailDraftMessage({
    to: hasEmailFlag ? null : params.run.extracted_json.senderEmail,
    subject: params.run.draft_reply_subject,
    body: params.run.draft_reply_body,
  });

  const messagePayload: { raw: string; threadId?: string } = { raw };
  if (params.run.gmail_thread_id) {
    messagePayload.threadId = params.run.gmail_thread_id;
  }

  // Draft-only endpoint: never calls /messages/send
  const res = await fetchImpl("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: messagePayload,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };

  if (!res.ok || !data.id) {
    throw new Error(
      `Gmail draft creation failed (${res.status}): ${data.error?.message || "missing draft id"}`
    );
  }

  return { draftId: data.id };
}
