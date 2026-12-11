import { z } from "zod";

export const SourceChannelSchema = z.enum(["email", "web_form", "pdf_text"]);

export const PlaybookIdSchema = z.enum(["creator_agency", "b2b_quotes", "real_estate"]);
export type PlaybookId = z.infer<typeof PlaybookIdSchema>;

export const IntakeInputSchema = z.object({
  sourceChannel: SourceChannelSchema.default("email"),
  playbook: PlaybookIdSchema.default("b2b_quotes"),
  subject: z.string().trim().max(240).default(""),
  senderHint: z.string().trim().max(200).optional().default(""),
  rawText: z
    .string()
    .trim()
    .min(10, "rawText must be at least 10 characters so there is real source content to verify.")
    .max(25_000, "rawText exceeds 25,000 character limit."),
});

export type IntakeInput = z.infer<typeof IntakeInputSchema>;

export const CreatorDealTermsSchema = z.object({
  deliverables: z.string().nullable(),
  usageRights: z.string().nullable(),
  exclusivityCategory: z.string().nullable(),
  exclusivityWindow: z.string().nullable(),
  paymentTerms: z.string().nullable(),
  commissionRatePct: z.number().min(0).max(100),
  grossNumeric: z.number().nullable(),
  agencyCutFormatted: z.string().nullable(),
  creatorNetFormatted: z.string().nullable(),
  hasPerpetualUsageRisk: z.boolean(),
  hasAiLikenessClause: z.boolean(),
  exclusivityConflict: z.string().nullable(),
});

export type CreatorDealTerms = z.infer<typeof CreatorDealTermsSchema>;

export const ExtractedFieldsSchema = z.object({
  senderName: z.string().nullable(),
  senderEmail: z.string().nullable(),
  companyName: z.string().nullable(),
  requestType: z.enum([
    "quote_request",
    "service_inquiry",
    "scheduling",
    "billing_invoice",
    "status_update",
    "other",
  ]),
  budgetAmount: z.string().nullable(),
  deadlineDate: z.string().nullable(),
  summary: z.string(),
  creatorTerms: CreatorDealTermsSchema.optional(),
});

export type ExtractedFields = z.infer<typeof ExtractedFieldsSchema>;

export const VerificationFlagSchema = z.object({
  code: z.enum([
    "HALLUCINATED_AMOUNT",
    "UNVERIFIED_EMAIL",
    "UNVERIFIED_DEADLINE",
    "PREMATURE_APPROVAL_CLAIM",
    "MISSING_CRITICAL_FIELD",
    "EXCLUSIVITY_CONFLICT",
    "USAGE_RIGHTS_SCOPE_RISK",
    "AI_LIKENESS_CLAUSE",
  ]),
  severity: z.enum(["block", "warn"]),
  field: z.string(),
  message: z.string(),
});

export type VerificationFlag = z.infer<typeof VerificationFlagSchema>;

export const VerifiedIntakeResultSchema = z.object({
  idempotencyKey: z.string(),
  overallStatus: z.enum(["READY_TO_SYNC", "NEEDS_HUMAN_CHECK", "BLOCKED"]),
  sourceChannel: SourceChannelSchema,
  playbook: PlaybookIdSchema.default("b2b_quotes"),
  extracted: ExtractedFieldsSchema,
  flags: z.array(VerificationFlagSchema),
  safeReplyDraft: z.object({
    to: z.string().nullable(),
    subject: z.string(),
    body: z.string(),
    containsHumanBlanks: z.boolean(),
  }),
  checkedAt: z.string(),
});

export type VerifiedIntakeResult = z.infer<typeof VerifiedIntakeResultSchema>;
