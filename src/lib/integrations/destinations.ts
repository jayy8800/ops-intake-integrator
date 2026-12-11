import type { PersistedIntakeRun } from "../persistence";

export type FetchLike = typeof fetch;

export interface AirtableConfig {
  apiKey: string;
  baseId: string;
  tableName: string;
}

export function getAirtableConfig(): AirtableConfig | null {
  const apiKey = process.env.AIRTABLE_API_KEY?.trim();
  const baseId = process.env.AIRTABLE_BASE_ID?.trim();
  const tableName = process.env.AIRTABLE_TABLE_NAME?.trim() || "Brand Deals";
  if (!apiKey || !baseId) return null;
  return { apiKey, baseId, tableName };
}

export function getSlackWebhookUrl(): string | null {
  const url = process.env.SLACK_WEBHOOK_URL?.trim();
  if (!url || !url.startsWith("https://hooks.slack.com/")) return null;
  return url;
}

/**
 * Syncs a verified deal record into an agency's Airtable Base (hard-blocks BLOCKED runs).
 */
export async function createAirtableDealRecord(params: {
  config: AirtableConfig;
  run: PersistedIntakeRun;
  fetchImpl?: FetchLike;
}): Promise<{ recordId: string }> {
  if (params.run.status === "BLOCKED") {
    throw new Error("Refused Airtable sync: run is BLOCKED by the verification gate.");
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const ex = params.run.extracted_json;
  const terms = ex.creatorTerms;

  const url = `https://api.airtable.com/v0/${encodeURIComponent(
    params.config.baseId
  )}/${encodeURIComponent(params.config.tableName)}`;

  const res = await fetchImpl(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: {
        "Brand / Company": ex.companyName || "Unknown",
        Contact: ex.senderName || "",
        Email: ex.senderEmail || "",
        "Gross Offer": ex.budgetAmount || "",
        "Agency Cut (20%)": terms?.agencyCutFormatted || "",
        Deliverables: terms?.deliverables || "",
        "Usage Rights": terms?.usageRights || "",
        "Payment Terms": terms?.paymentTerms || "",
        "Target Date": ex.deadlineDate || "",
        Status: params.run.status,
        "Idempotency Key": params.run.idempotency_key,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Airtable API error (${res.status})`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) {
    throw new Error("Airtable API did not return a record id.");
  }
  return { recordId: data.id };
}

/**
 * Sends a clean Slack #deals-pipeline alert for verified deals OR blocked risks.
 */
export async function postSlackDealAlert(params: {
  webhookUrl: string;
  run: PersistedIntakeRun;
  fetchImpl?: FetchLike;
}): Promise<{ ok: true }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const ex = params.run.extracted_json;
  const terms = ex.creatorTerms;

  const statusTag =
    params.run.status === "BLOCKED"
      ? "BLOCKED"
      : params.run.status === "NEEDS_HUMAN_CHECK"
        ? "NEEDS CHECK"
        : "VERIFIED";

  const lines = [
    `*[${statusTag}] ${ex.companyName || params.run.subject || "Inbound Brand Deal"}*`,
    `Offer: ${ex.budgetAmount || "Not stated"}${terms?.agencyCutFormatted ? ` (Agency 20%: ${terms.agencyCutFormatted})` : ""}`,
    terms?.deliverables ? `Deliverables: ${terms.deliverables}` : null,
    terms?.usageRights ? `Usage Rights: ${terms.usageRights}` : null,
    params.run.verification_flags.length > 0
      ? `Flag: ${params.run.verification_flags[0].message}`
      : "All extracted details matched the original message.",
  ].filter(Boolean);

  const res = await fetchImpl(params.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: lines.join("\n") }),
  });

  if (!res.ok) {
    throw new Error(`Slack webhook failed (${res.status})`);
  }
  return { ok: true };
}
