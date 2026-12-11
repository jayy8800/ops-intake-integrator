import type { CreatorDealTerms } from "./schemas";

export interface ActiveExclusivityRule {
  category: string;
  brand: string;
  activeUntil: string;
}

/**
 * Default roster exclusivity rules used when no workspace-specific roster rules
 * are supplied. Keeps the verifier deterministic and immediately testable.
 */
export const DEFAULT_ACTIVE_EXCLUSIVITIES: ActiveExclusivityRule[] = [
  {
    category: "skincare",
    brand: "Lumina Skin Co.",
    activeUntil: "2027-01-31",
  },
];

function parseGrossAmount(rawBudget: string | null): number | null {
  if (!rawBudget) return null;
  const cleaned = rawBudget.replace(/,/g, "");
  const m = cleaned.match(/(\d+(?:\.\d{1,2})?)/);
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function formatUsd(amount: number): string {
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

function extractDeliverables(rawText: string): string | null {
  const matches = rawText.match(
    /\b\d+\s+(?:dedicated\s+)?(?:youtube(?:\s+integration|\s+video)?s?|ig\s+reels?|ig\s+stor(?:y|ies)|instagram\s+(?:reels?|stor(?:y|ies)|posts?)|tiktok(?:\s+videos?|\s+posts?)?|ugc\s+(?:videos?|ads?|variations?)|shorts?)(?:\s*(?:\+|and|,)\s*\d+\s+(?:dedicated\s+)?(?:youtube(?:\s+integration|\s+video)?s?|ig\s+reels?|ig\s+stor(?:y|ies)|instagram\s+(?:reels?|stor(?:y|ies)|posts?)|tiktok(?:\s+videos?|\s+posts?)?|ugc\s+(?:videos?|ads?|variations?)|shorts?))*/i
  );
  return matches ? matches[0].replace(/\s+/g, " ").trim() : null;
}

function extractUsageRights(rawText: string): string | null {
  const m = rawText.match(
    /\b(perpetual(?:\s+paid)?\s+(?:usage|whitelisting|amplification)(?:\s+rights)?|\d+[- ]?(?:day|month|year)s?\s+(?:paid\s+)?(?:usage|whitelisting|spark\s+ads?|amplification)(?:\s+rights)?|in\s+perpetuity|whitelisting|spark\s+ads?)\b/i
  );
  return m ? m[0].replace(/\s+/g, " ").trim() : null;
}

function extractPaymentTerms(rawText: string): string | null {
  const m = rawText.match(/\b(net[- ]?(?:15|30|45|60|90)|50%\s+upfront|upon\s+delivery|prepaid)\b/i);
  return m ? m[0].replace(/\s+/g, " ").trim() : null;
}

function extractExclusivity(rawText: string): {
  category: string | null;
  window: string | null;
} {
  const m = rawText.match(
    /\b(\d+[- ]?(?:day|month|year)s?)\s+([a-z][a-z\s/-]{2,24}?)\s+exclusivity\b/i
  );
  if (m) {
    return {
      window: m[1].trim(),
      category: m[2].trim().toLowerCase(),
    };
  }
  const catOnly = rawText.match(
    /\bexclusivity\s+(?:in|for|across)\s+([a-z][a-z\s/-]{2,24}?)(?:\s+for\s+(\d+[- ]?(?:day|month|year)s?))?(?:[.,;\n]|$)/i
  );
  if (catOnly) {
    return {
      category: catOnly[1].trim().toLowerCase(),
      window: catOnly[2] ? catOnly[2].trim() : null,
    };
  }
  return { category: null, window: null };
}

/**
 * Deterministically extracts creator/talent-agency commercial terms from raw text
 * and evaluates commission splits, perpetual usage risk, AI-likeness clauses,
 * and active category exclusivity conflicts.
 */
export function analyzeCreatorDeal(
  rawText: string,
  budgetAmount: string | null,
  companyName: string | null,
  options?: {
    commissionRatePct?: number;
    activeExclusivities?: ActiveExclusivityRule[];
  }
): CreatorDealTerms {
  const commissionRatePct = options?.commissionRatePct ?? 20;
  const activeExclusivities = options?.activeExclusivities ?? DEFAULT_ACTIVE_EXCLUSIVITIES;

  const grossNumeric = parseGrossAmount(budgetAmount);
  const agencyCut = grossNumeric !== null ? (grossNumeric * commissionRatePct) / 100 : null;
  const creatorNet = grossNumeric !== null && agencyCut !== null ? grossNumeric - agencyCut : null;

  const deliverables = extractDeliverables(rawText);
  const usageRights = extractUsageRights(rawText);
  const paymentTerms = extractPaymentTerms(rawText);
  const { category: exclusivityCategory, window: exclusivityWindow } = extractExclusivity(rawText);

  const hasPerpetualUsageRisk = /\b(perpetual|in\s+perpetuity|unlimited\s+(?:paid\s+)?usage)\b/i.test(
    rawText
  );
  const hasAiLikenessClause =
    /\b(ai\s+likeness|ai\s+training|synthetic\s+(?:voice|likeness|avatar)|digital\s+twin|no-?ai\s+clause|train\s+(?:our|ai)\s+models)\b/i.test(
      rawText
    );

  // Detect active category exclusivity overlap against a DIFFERENT brand
  let exclusivityConflict: string | null = null;
  const normalizedCompany = (companyName || "").toLowerCase();
  const rawLower = rawText.toLowerCase();

  for (const rule of activeExclusivities) {
    const sameBrand =
      normalizedCompany.length > 0 &&
      (rule.brand.toLowerCase().includes(normalizedCompany) ||
        normalizedCompany.includes(rule.brand.toLowerCase().split(" ")[0]));
    if (sameBrand) continue;

    const categoryMentioned =
      (exclusivityCategory && exclusivityCategory.includes(rule.category.toLowerCase())) ||
      (rawLower.includes(rule.category.toLowerCase()) && /\bexclusiv/i.test(rawText));

    if (categoryMentioned) {
      exclusivityConflict = `Overlaps active ${rule.category} exclusivity with ${rule.brand} (locked until ${rule.activeUntil}).`;
      break;
    }
  }

  return {
    deliverables,
    usageRights,
    exclusivityCategory,
    exclusivityWindow,
    paymentTerms,
    commissionRatePct,
    grossNumeric,
    agencyCutFormatted: agencyCut !== null ? formatUsd(agencyCut) : null,
    creatorNetFormatted: creatorNet !== null ? formatUsd(creatorNet) : null,
    hasPerpetualUsageRisk,
    hasAiLikenessClause,
    exclusivityConflict,
  };
}
