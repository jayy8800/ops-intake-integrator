import crypto from "node:crypto";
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
 * the raw source text so blank fields and AI hallucinations cannot silently sync.
 */
export function verifyExtraction(
  input: IntakeInput,
  extracted: ExtractedFields
): VerifiedIntakeResult {
  const flags: VerificationFlag[] = [];
  const rawLower = input.rawText.toLowerCase();
  const fullSourceLower = `${input.subject}\n${input.senderHint}\n${input.rawText}`.toLowerCase();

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

  const hasBlock = flags.some((f) => f.severity === "block");
  const hasWarn = flags.some((f) => f.severity === "warn");
  const overallStatus = hasBlock
    ? "BLOCKED"
    : hasWarn
      ? "NEEDS_HUMAN_CHECK"
      : "READY_TO_SYNC";

  // Build playbook-aware safe reply draft with explicit human-check blanks (never auto-sent)
  const greetingName = extracted.senderName ? extracted.senderName.split(/\s+/)[0] : "there";
  const playbook = input.playbook || "b2b_quotes";
  const blankNotes: string[] = [];
  if (!extracted.budgetAmount || flags.some((f) => f.field === "budgetAmount")) {
    blankNotes.push("- Budget / scope confirmation: [YOUR CHECKED BUDGET]");
  }
  if (!extracted.deadlineDate || flags.some((f) => f.field === "deadlineDate")) {
    blankNotes.push("- Target date / next step: [YOUR CHECKED TIMELINE]");
  }
  if (hasBlock) {
    blankNotes.push("- Open verification item: [YOUR CHECKED ANSWER FROM RAW SOURCE]");
  }

  let openerLine = `Thanks for reaching out${extracted.companyName ? ` from ${extracted.companyName}` : ""}. We received your ${extracted.requestType.replace(/_/g, " ")}.`;
  let cleanConfirmLine = `We logged your details (${extracted.budgetAmount}, target ${extracted.deadlineDate}) and will follow up at [YOUR TIME 1].`;

  if (playbook === "creator_agency") {
    openerLine = `Thanks for reaching out${extracted.companyName ? ` from ${extracted.companyName}` : ""} about working together.`;
    cleanConfirmLine = `I noted the ${extracted.budgetAmount} budget and ${extracted.deadlineDate} target launch date. Happy to confirm deliverables, usage rights, and next steps at [YOUR TIME 1].`;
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
    playbook: input.playbook || "b2b_quotes",
    extracted,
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
