import crypto from "node:crypto";
import { analyzeCreatorDeal, type ActiveExclusivityRule } from "./creator-deal-rules";
import type {
  ExtractedFields,
  IntakeInput,
  VerificationFlag,
  VerifiedIntakeResult,
} from "./schemas";

const TENTATIVE_SOURCE_RE =
  /\b(pending|hearing scheduled|no decision|under review|draft|estimate|subject to approval|tbd|waiting on|not yet approved|unconfirmed)\b/i;

const DEFINITIVE_APPROVAL_RE =
  /\b(approved|confirmed|finalized|signed off|cleared|completed)\b/i;

function normalizeDigits(val: string): string {
  return val.replace(/[^0-9.]/g, "");
}

/**
 * Deterministic SHA-256 fingerprint so duplicate webhooks or retried emails
 * produce the exact same idempotencyKey and never create duplicate CRM/Sheet rows.
 */
export function computeIdempotencyKey(input: IntakeInput): string {
  const normalized = [
    input.sourceChannel,
    input.subject.trim().toLowerCase(),
    input.senderHint.trim().toLowerCase(),
    input.rawText.replace(/\s+/g, " ").trim().toLowerCase(),
  ].join("|");
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 24);
}

/**
 * Deterministic Source-Verification Gate.
 * Checks every extracted field (whether from rules or an LLM) directly against
 * the raw source text so blank fields, AI hallucinations, and creator exclusivity
 * conflicts cannot silently sync to Airtable, Google Sheets, or client CRMs.
 */
export function verifyExtraction(
  input: IntakeInput,
  extracted: ExtractedFields,
  options?: {
    activeExclusivities?: ActiveExclusivityRule[];
  }
): VerifiedIntakeResult {
  const flags: VerificationFlag[] = [];
  const rawLower = input.rawText.toLowerCase();
  const fullSourceLower = `${input.subject}\n${input.senderHint}\n${input.rawText}`.toLowerCase();
  const playbook = input.playbook || "b2b_quotes";

  // Check 1: Budget / dollar amount must actually appear in the raw source text
  if (extracted.budgetAmount) {
    const claimedDigits = normalizeDigits(extracted.budgetAmount);
    const rawDigits = input.rawText.replace(/,/g, "");
    if (!claimedDigits || !rawDigits.includes(claimedDigits)) {
      flags.push({
        code: "HALLUCINATED_AMOUNT",
        severity: "block",
        field: "budgetAmount",
        message: `Claimed amount "${extracted.budgetAmount}" does not appear in the raw source text.`,
      });
    }
  }

  // Check 2: Email must actually appear visibly in rawText or senderHint
  if (extracted.senderEmail) {
    if (!fullSourceLower.includes(extracted.senderEmail.toLowerCase())) {
      flags.push({
        code: "UNVERIFIED_EMAIL",
        severity: "warn",
        field: "senderEmail",
        message: `Extracted email "${extracted.senderEmail}" was not found in the raw input.`,
      });
    }
  } else {
    flags.push({
      code: "MISSING_CRITICAL_FIELD",
      severity: "warn",
      field: "senderEmail",
      message: "No visible reply email found in the source input.",
    });
  }

  // Check 3: Deadline date must match tokens present in rawText
  if (extracted.deadlineDate) {
    const tokens = extracted.deadlineDate
      .toLowerCase()
      .split(/[\s,\-/]+/)
      .filter((t) => t.length >= 2);
    const allPresent = tokens.length > 0 && tokens.every((tok) => rawLower.includes(tok));
    if (!allPresent) {
      flags.push({
        code: "UNVERIFIED_DEADLINE",
        severity: "warn",
        field: "deadlineDate",
        message: `Claimed deadline "${extracted.deadlineDate}" is not grounded in the raw text.`,
      });
    }
  }

  // Check 4: Block premature "approved / confirmed" summaries when raw source shows pending/hearing
  if (
    DEFINITIVE_APPROVAL_RE.test(extracted.summary) &&
    TENTATIVE_SOURCE_RE.test(input.rawText)
  ) {
    flags.push({
      code: "PREMATURE_APPROVAL_CLAIM",
      severity: "block",
      field: "summary",
      message:
        "Summary claims approval or confirmation, but raw source contains pending/unconfirmed status language.",
    });
  }

  // Check 5: Flag missing company name explicitly so blank boxes never look settled
  if (!extracted.companyName) {
    flags.push({
      code: "MISSING_CRITICAL_FIELD",
      severity: "warn",
      field: "companyName",
      message: "Company name was not stated in the input; verify before CRM sync.",
    });
  }

  // Check 6 (Creator & Talent Agency Guardrails): Deliverables, Commission Split, Usage Rights, Exclusivity, AI-Likeness
  let enrichedExtracted: ExtractedFields = extracted;
  if (playbook === "creator_agency") {
    const budgetGrounded = !flags.some((f) => f.field === "budgetAmount");
    const creatorTerms = analyzeCreatorDeal(
      input.rawText,
      budgetGrounded ? extracted.budgetAmount : null,
      extracted.companyName,
      { activeExclusivities: options?.activeExclusivities }
    );
    enrichedExtracted = { ...extracted, creatorTerms };

    if (creatorTerms.exclusivityConflict) {
      flags.push({
        code: "EXCLUSIVITY_CONFLICT",
        severity: "block",
        field: "exclusivity",
        message: creatorTerms.exclusivityConflict,
      });
    }

    if (creatorTerms.hasPerpetualUsageRisk) {
      flags.push({
        code: "USAGE_RIGHTS_SCOPE_RISK",
        severity: "warn",
        field: "usageRights",
        message:
          "Brand requested perpetual or unlimited usage rights. Confirm buyout pricing before accepting.",
      });
    }

    if (creatorTerms.hasAiLikenessClause) {
      flags.push({
        code: "AI_LIKENESS_CLAUSE",
        severity: "warn",
        field: "usageRights",
        message:
          "AI likeness, model training, or no-AI legal language detected. Review contract terms carefully.",
      });
    }
  }

  const hasBlock = flags.some((f) => f.severity === "block");
  const hasWarn = flags.some((f) => f.severity === "warn");
  const overallStatus = hasBlock
    ? "BLOCKED"
    : hasWarn
      ? "NEEDS_HUMAN_CHECK"
      : "READY_TO_SYNC";

  // Build playbook-aware safe reply draft with explicit human-check blanks (never auto-sent)
  const greetingName = extracted.senderName ? extracted.senderName.split(/\s+/)[0] : "there";
  const blankNotes: string[] = [];
  if (!extracted.budgetAmount || flags.some((f) => f.field === "budgetAmount")) {
    blankNotes.push(
      playbook === "creator_agency"
        ? "- Gross rate / scope confirmation: [YOUR CHECKED RATE]"
        : "- Budget / scope confirmation: [YOUR CHECKED BUDGET]"
    );
  }
  if (!extracted.deadlineDate || flags.some((f) => f.field === "deadlineDate")) {
    blankNotes.push("- Target go-live / draft timeline: [YOUR CHECKED TIMELINE]");
  }
  if (flags.some((f) => f.code === "EXCLUSIVITY_CONFLICT")) {
    blankNotes.push("- Category exclusivity conflict check: [CONFIRM ALTERNATE CREATOR OR WINDOW]");
  }
  if (flags.some((f) => f.code === "USAGE_RIGHTS_SCOPE_RISK" || f.code === "AI_LIKENESS_CLAUSE")) {
    blankNotes.push("- Usage rights & AI likeness terms: [YOUR CHECKED USAGE BUYOUT]");
  }
  if (hasBlock && !flags.some((f) => f.code === "EXCLUSIVITY_CONFLICT")) {
    blankNotes.push("- Open verification item: [YOUR CHECKED ANSWER FROM RAW SOURCE]");
  }

  let openerLine = `Thanks for reaching out${extracted.companyName ? ` from ${extracted.companyName}` : ""}. We received your ${extracted.requestType.replace(/_/g, " ")}.`;
  let cleanConfirmLine = `We logged your details (${extracted.budgetAmount}, target ${extracted.deadlineDate}) and will follow up at [YOUR TIME 1].`;

  if (playbook === "creator_agency") {
    const terms = enrichedExtracted.creatorTerms;
    openerLine = `Thanks for reaching out${extracted.companyName ? ` from ${extracted.companyName}` : ""} about partnering with our roster.`;
    const delivPart = terms?.deliverables ? ` for ${terms.deliverables}` : "";
    const usagePart = terms?.usageRights ? ` (${terms.usageRights})` : "";
    cleanConfirmLine = `We logged your brief${delivPart} at ${extracted.budgetAmount}${usagePart} targeting ${extracted.deadlineDate}. Happy to confirm creator availability and final terms at [YOUR TIME 1].`;
  } else if (playbook === "real_estate") {
    openerLine = `Thanks for reaching out${extracted.companyName ? ` from ${extracted.companyName}` : ""} regarding the space inquiry.`;
    cleanConfirmLine = `We noted your ${extracted.budgetAmount} budget and ${extracted.deadlineDate} target timeline, and can confirm availability and tour slots at [YOUR TIME 1].`;
  }

  const replyLines = [`Hi ${greetingName},`, "", openerLine];

  if (blankNotes.length > 0) {
    replyLines.push("", "Before we lock in next steps, let us confirm:", ...blankNotes);
  } else {
    replyLines.push("", cleanConfirmLine);
  }

  replyLines.push("", "Best,", "[YOUR NAME]");
  const replyBody = replyLines.join("\n");

  return {
    idempotencyKey: computeIdempotencyKey(input),
    overallStatus,
    sourceChannel: input.sourceChannel,
    playbook,
    extracted: enrichedExtracted,
    flags,
    safeReplyDraft: {
      to: flags.some((f) => f.field === "senderEmail") ? null : extracted.senderEmail,
      subject: input.subject ? `Re: ${input.subject}` : "Following up on your request",
      body: replyBody,
      containsHumanBlanks: /\[[A-Z0-9\s]+\]/.test(replyBody),
    },
    checkedAt: new Date().toISOString(),
  };
}
