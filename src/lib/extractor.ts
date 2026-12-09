import type { ExtractedFields, IntakeInput } from "./schemas";

const EMAIL_RE = /\b([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,12})\b/;
const MONEY_RE = /(?:\$|CAD\s*|USD\s*)\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?(?:\s*[kK])?/;
const DATE_PATTERN =
  "\\d{4}-\\d{2}-\\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?";
const DATE_RE = new RegExp(`\\b(${DATE_PATTERN})\\b`, "i");
const DEADLINE_LABELED_RE = new RegExp(
  `(?:target\\s+deadline|deadline|due\\s+date|due\\s+by|needed\\s+by|completed\\s+by|by)\\s*[:\\s]+(${DATE_PATTERN})\\b`,
  "i"
);

function extractDeadlineDate(rawText: string): string | null {
  const labeled = DEADLINE_LABELED_RE.exec(rawText);
  if (labeled) return labeled[1].trim();

  // Skip generic header "Date: YYYY-MM-DD" lines when looking for a fallback deadline
  const withoutHeaderDate = rawText.replace(/^Date\s*:.*$/gim, "");
  const fallback = DATE_RE.exec(withoutHeaderDate);
  return fallback ? fallback[1].trim() : null;
}

function inferRequestType(combined: string): ExtractedFields["requestType"] {
  const t = combined.toLowerCase();
  if (/\b(quote|estimate|proposal|rfp|pricing|bid)\b/.test(t)) return "quote_request";
  if (/\b(invoice|payment|billing|receipt|wire|balance due)\b/.test(t)) return "billing_invoice";
  if (/\b(schedule|book|walkthrough|meeting|call|appointment|availability)\b/.test(t)) {
    return "scheduling";
  }
  if (/\b(status|permit|hearing|approval|update|inspection|review)\b/.test(t)) {
    return "status_update";
  }
  if (/\b(service|help|looking for|need|support|maintenance|install)\b/.test(t)) {
    return "service_inquiry";
  }
  return "other";
}

function extractSenderName(rawText: string, senderHint: string): string | null {
  const hintMatch = senderHint.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-zA-Z'\-]+)?)\s*[<(]/);
  if (hintMatch) return hintMatch[1].trim();

  const fromMatch = rawText.match(/^(?:From|Name|Contact)\s*:\s*([A-Z][a-z]+(?:\s+[A-Z][a-zA-Z'\-]+)?)/m);
  if (fromMatch) return fromMatch[1].trim();

  const signOffMatch = rawText.match(
    /(?:Thanks|Best|Regards|Cheers|Sincerely),?\s*\n+\s*([A-Z][a-z]+(?:\s+[A-Z][a-zA-Z'\-]+)?)/
  );
  if (signOffMatch) return signOffMatch[1].trim();

  return null;
}

function extractCompanyName(rawText: string): string | null {
  const labeled = rawText.match(/^(?:Company|Organization|Business|Firm)\s*:\s*(.+)$/im);
  if (labeled) return labeled[1].trim().slice(0, 120);

  const entity = rawText.match(
    /\b([A-Z][A-Za-z0-9&'\-]+(?:\s+[A-Z][A-Za-z0-9&'\-]+){0,4}\s+(?:Inc\.?|Ltd\.?|LLC|Corp\.?|Group|Partners|Architects|Consulting|Clinic|Realty|Solutions|Services|Mechanical|Logistics))(?=$|[\s,;!?])/
  );
  if (entity) return entity[1].trim();

  return null;
}

/**
 * Deterministic baseline extractor ($0 token cost, zero hallucination).
 * Pluggable seam: later an LLM provider (Gemini Flash / GPT-4o-mini) can produce
 * the same ExtractedFields shape and pass directly into verifyExtraction().
 */
export function extractDeterministically(input: IntakeInput): ExtractedFields {
  const combined = `${input.subject}\n${input.senderHint}\n${input.rawText}`;

  const emailMatch = EMAIL_RE.exec(combined);
  const moneyMatch = MONEY_RE.exec(input.rawText);
  const deadlineDate = extractDeadlineDate(input.rawText);

  const firstMeaningfulLine =
    input.rawText
      .split(/\n+/)
      .map((l) => l.trim())
      .find((l) => l.length > 15 && !/^(from|to|subject|date):/i.test(l)) ||
    input.subject ||
    input.rawText.slice(0, 140);

  return {
    senderName: extractSenderName(input.rawText, input.senderHint),
    senderEmail: emailMatch ? emailMatch[1].toLowerCase() : null,
    companyName: extractCompanyName(input.rawText),
    requestType: inferRequestType(combined),
    budgetAmount: moneyMatch ? moneyMatch[0].trim() : null,
    deadlineDate,
    summary: firstMeaningfulLine.slice(0, 200),
  };
}
