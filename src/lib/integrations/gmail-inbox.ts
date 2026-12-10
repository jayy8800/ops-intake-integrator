import { extractPdfIntakeText, MAX_PDF_BYTES, type PdfTextExtractor } from "../pdf";
import type { FetchLike } from "./google";

export interface GmailPayloadPart {
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name?: string; value?: string }>;
  body?: {
    data?: string;
    attachmentId?: string;
    size?: number;
  };
  parts?: GmailPayloadPart[];
}

export interface GmailFullMessage {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  payload?: GmailPayloadPart;
}

export interface ParsedInboxEmail {
  gmailMessageId: string;
  gmailThreadId: string | null;
  subject: string;
  senderHint: string;
  rawText: string;
  attachmentFilename: string | null;
}

export function normalizeLabelKey(name: string): string {
  return name.trim().toLowerCase().replace(/[\s_-]+/g, "-");
}

export function buildGmailIntakeQuery(label: string): string {
  const cleanLabel = label.replace(/"/g, "").trim() || "Ops-Intake";
  // Strictly scoped to the dedicated label only (never reads private unlabeled emails).
  // Intentionally omits -in:sent so self-sent test emails with the Ops-Intake label are still captured.
  return `label:${normalizeLabelKey(cleanLabel)} -in:draft -in:spam -in:trash`;
}

export function decodeBase64Url(data: string): Buffer {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64");
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function getHeaderValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string
): string {
  if (!headers) return "";
  const target = name.toLowerCase();
  const match = headers.find((h) => h.name?.toLowerCase() === target);
  return match?.value?.trim() || "";
}

export function extractTextAndPdfParts(root: GmailPayloadPart | undefined): {
  plainTexts: string[];
  htmlTexts: string[];
  pdfAttachments: Array<{ filename: string; attachmentId?: string; inlineData?: string; size?: number }>;
} {
  const plainTexts: string[] = [];
  const htmlTexts: string[] = [];
  const pdfAttachments: Array<{
    filename: string;
    attachmentId?: string;
    inlineData?: string;
    size?: number;
  }> = [];

  function walk(part: GmailPayloadPart | undefined) {
    if (!part) return;
    const mime = (part.mimeType || "").toLowerCase();
    const filename = (part.filename || "").trim();

    if (mime === "application/pdf" || filename.toLowerCase().endsWith(".pdf")) {
      if (part.body?.attachmentId || part.body?.data) {
        pdfAttachments.push({
          filename: filename || "attachment.pdf",
          attachmentId: part.body.attachmentId,
          inlineData: part.body.data,
          size: part.body.size,
        });
      }
    } else if (mime === "text/plain" && part.body?.data) {
      const text = decodeBase64Url(part.body.data).toString("utf8").trim();
      if (text) plainTexts.push(text);
    } else if (mime === "text/html" && part.body?.data) {
      const html = decodeBase64Url(part.body.data).toString("utf8").trim();
      if (html) htmlTexts.push(html);
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(root);
  return { plainTexts, htmlTexts, pdfAttachments };
}

async function fetchWithTimeout(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveGmailLabelId(params: {
  accessToken: string;
  label: string;
  fetchImpl?: FetchLike;
}): Promise<{ labelId: string; labelName: string } | null> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const res = await fetchWithTimeout(
    fetchImpl,
    "https://gmail.googleapis.com/gmail/v1/users/me/labels",
    {
      method: "GET",
      headers: { Authorization: `Bearer ${params.accessToken}` },
    }
  );

  const data = (await res.json().catch(() => ({}))) as {
    labels?: Array<{ id?: string; name?: string }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    if (res.status === 403) {
      throw new Error(
        `Gmail inbox read requires the gmail.readonly OAuth scope (${data.error?.message || "403 insufficient scope"}). Re-authorize your refresh token in OAuth Playground with spreadsheets, gmail.compose, and gmail.readonly.`
      );
    }
    throw new Error(
      `Gmail list labels failed (${res.status}): ${data.error?.message || "unknown error"}`
    );
  }

  const targetKey = normalizeLabelKey(params.label);
  const match = (data.labels || []).find(
    (l) => l.id && l.name && normalizeLabelKey(l.name) === targetKey
  );

  if (!match || !match.id || !match.name) {
    return null;
  }

  return { labelId: match.id, labelName: match.name };
}

async function getConnectedGmailEmail(
  accessToken: string,
  fetchImpl: FetchLike
): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      "https://gmail.googleapis.com/gmail/v1/users/me/profile",
      {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { emailAddress?: string };
    return data.emailAddress || null;
  } catch {
    return null;
  }
}

export async function listLabeledGmailMessageIds(params: {
  accessToken: string;
  label: string;
  maxResults?: number;
  fetchImpl?: FetchLike;
}): Promise<{
  messages: Array<{ id: string; threadId?: string }>;
  labelName: string;
  connectedEmail: string | null;
}> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const maxResults = Math.min(Math.max(params.maxResults ?? 10, 1), 15);

  const [resolved, connectedEmail] = await Promise.all([
    resolveGmailLabelId({
      accessToken: params.accessToken,
      label: params.label,
      fetchImpl,
    }),
    getConnectedGmailEmail(params.accessToken, fetchImpl),
  ]);

  if (!resolved) {
    const acctText = connectedEmail ? ` in ${connectedEmail}` : " in your connected Gmail account";
    throw new Error(
      `Gmail label "${params.label}" was not found${acctText}. Create a label named "${params.label}" in that exact Gmail inbox and apply it to your test email.`
    );
  }

  // Note: Omit q=-in:draft because Gmail evaluates -in:draft at the thread level and hides
  // labeled threads that already have a draft reply. Spam/Trash are excluded by default.
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=${encodeURIComponent(
    resolved.labelId
  )}&maxResults=${maxResults}`;

  const res = await fetchWithTimeout(fetchImpl, url, {
    method: "GET",
    headers: { Authorization: `Bearer ${params.accessToken}` },
  });

  const data = (await res.json().catch(() => ({}))) as {
    messages?: Array<{ id: string; threadId?: string }>;
    error?: { message?: string; code?: number };
  };

  if (!res.ok) {
    if (res.status === 403) {
      throw new Error(
        `Gmail inbox read requires the gmail.readonly OAuth scope (${data.error?.message || "403 insufficient scope"}). Re-authorize your refresh token in OAuth Playground with spreadsheets, gmail.compose, and gmail.readonly.`
      );
    }
    throw new Error(
      `Gmail list messages failed (${res.status}): ${data.error?.message || "unknown error"}`
    );
  }

  return {
    messages: data.messages || [],
    labelName: resolved.labelName,
    connectedEmail,
  };
}

export async function fetchAndParseGmailMessage(params: {
  accessToken: string;
  messageId: string;
  fetchImpl?: FetchLike;
  pdfExtractor?: PdfTextExtractor;
}): Promise<ParsedInboxEmail> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const msgUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
    params.messageId
  )}?format=full`;

  const res = await fetchWithTimeout(fetchImpl, msgUrl, {
    method: "GET",
    headers: { Authorization: `Bearer ${params.accessToken}` },
  });

  const msg = (await res.json().catch(() => ({}))) as GmailFullMessage & {
    error?: { message?: string };
  };

  if (!res.ok || !msg.id) {
    throw new Error(
      `Failed to fetch Gmail message ${params.messageId} (${res.status}): ${msg.error?.message || "unknown error"}`
    );
  }

  if (Array.isArray(msg.labelIds) && msg.labelIds.includes("DRAFT")) {
    throw new Error("SKIP_DRAFT_MESSAGE");
  }

  const headers = msg.payload?.headers;
  const subject = getHeaderValue(headers, "Subject") || "(No subject)";
  // Prefer Reply-To over From so Typeform/Calendly/web-form notifications reply to the real sender
  const replyTo = getHeaderValue(headers, "Reply-To");
  const from = getHeaderValue(headers, "From");
  const senderHint = (replyTo || from).slice(0, 200);

  const { plainTexts, htmlTexts, pdfAttachments } = extractTextAndPdfParts(msg.payload);
  let bodyText = plainTexts.join("\n\n").trim();
  if (!bodyText && htmlTexts.length > 0) {
    bodyText = stripHtmlToText(htmlTexts.join("\n\n"));
  }
  if (!bodyText && msg.snippet) {
    bodyText = msg.snippet.trim();
  }

  let attachmentFilename: string | null = null;
  let pdfTextBlock = "";

  // Process first valid PDF attachment (<= 5 MB)
  for (const att of pdfAttachments) {
    if (att.size && att.size > MAX_PDF_BYTES) continue;
    try {
      let bytes: Uint8Array | null = null;
      if (att.inlineData) {
        bytes = new Uint8Array(decodeBase64Url(att.inlineData));
      } else if (att.attachmentId) {
        const attUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          msg.id
        )}/attachments/${encodeURIComponent(att.attachmentId)}`;
        const attRes = await fetchWithTimeout(fetchImpl, attUrl, {
          method: "GET",
          headers: { Authorization: `Bearer ${params.accessToken}` },
        });
        if (attRes.ok) {
          const attJson = (await attRes.json()) as { data?: string };
          if (attJson.data) {
            bytes = new Uint8Array(decodeBase64Url(attJson.data));
          }
        }
      }

      if (bytes && bytes.byteLength > 0 && bytes.byteLength <= MAX_PDF_BYTES) {
        const extracted = await extractPdfIntakeText(
          { bytes, fileName: att.filename, mimeType: "application/pdf" },
          params.pdfExtractor
        );
        attachmentFilename = att.filename;
        pdfTextBlock = `\n\n--- ATTACHED PDF (${att.filename}) ---\n${extracted.text}`;
        break;
      }
    } catch {
      // If a PDF attachment is scanned/corrupt, keep the email body text rather than dropping the email
    }
  }

  const combinedRaw = `${bodyText}${pdfTextBlock}`.trim().slice(0, 25_000);

  return {
    gmailMessageId: msg.id,
    gmailThreadId: msg.threadId || null,
    subject: subject.slice(0, 240),
    senderHint,
    rawText: combinedRaw || subject,
    attachmentFilename,
  };
}
