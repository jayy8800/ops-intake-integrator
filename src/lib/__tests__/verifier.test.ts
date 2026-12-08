import { describe, expect, it } from "vitest";
import { extractDeterministically } from "@/lib/extractor";
import type { ExtractedFields, IntakeInput } from "@/lib/schemas";
import { computeIdempotencyKey, verifyExtraction } from "@/lib/verifier";

describe("Ops Intake Integrator - Deterministic Source Verification Gate", () => {
  it("marks a complete, grounded client quote email as READY_TO_SYNC with zero flags", () => {
    const input: IntakeInput = {
      sourceChannel: "email",
      subject: "HVAC Retrofit Quote Request",
      senderHint: "Sarah Jenkins <sarah@northstarmechanical.ca>",
      rawText: [
        "Hi team,",
        "We need a quote for a 3-unit commercial retrofit for Northstar Mechanical Inc.",
        "Our approved budget ceiling is $18,500 and we need the estimate by 2026-12-20.",
        "Thanks,",
        "Sarah Jenkins",
      ].join("\n"),
    };

    const extracted = extractDeterministically(input);
    const result = verifyExtraction(input, extracted);

    expect(result.overallStatus).toBe("READY_TO_SYNC");
    expect(result.flags).toHaveLength(0);
    expect(result.extracted.senderEmail).toBe("sarah@northstarmechanical.ca");
    expect(result.extracted.companyName).toBe("Northstar Mechanical Inc.");
    expect(result.extracted.budgetAmount).toBe("$18,500");
    expect(result.extracted.deadlineDate).toBe("2026-12-20");
    expect(result.safeReplyDraft.to).toBe("sarah@northstarmechanical.ca");
    expect(result.safeReplyDraft.containsHumanBlanks).toBe(true);
  });

  it("BLOCKS when an AI extraction hallucinates a dollar amount not present in the raw email", () => {
    const input: IntakeInput = {
      sourceChannel: "email",
      subject: "Service inquiry",
      senderHint: "mike@apexclinic.ca",
      rawText: "Hi, we are Apex Dental Clinic in Oakville looking for help syncing intake forms.",
    };

    const hallucinatedAiOutput: ExtractedFields = {
      senderName: "Mike",
      senderEmail: "mike@apexclinic.ca",
      companyName: "Apex Dental Clinic",
      requestType: "service_inquiry",
      budgetAmount: "$25,000", // Hallucinated by AI - NOT in rawText
      deadlineDate: null,
      summary: "Apex Dental Clinic wants intake form sync.",
    };

    const result = verifyExtraction(input, hallucinatedAiOutput);

    expect(result.overallStatus).toBe("BLOCKED");
    expect(result.flags.some((f) => f.code === "HALLUCINATED_AMOUNT")).toBe(true);
    expect(result.safeReplyDraft.body).toContain("[YOUR CHECKED BUDGET]");
  });

  it("BLOCKS when an AI summary claims approval even though the raw source says hearing scheduled / pending", () => {
    const input: IntakeInput = {
      sourceChannel: "pdf_text",
      subject: "Municipal Planning Status",
      senderHint: "ops@scsconsulting.ca",
      rawText:
        "File 26-118400 for SCS Consulting Group: Status is Hearing Scheduled. No decision on record; pending committee review.",
    };

    const optimisticAiOutput: ExtractedFields = {
      senderName: null,
      senderEmail: "ops@scsconsulting.ca",
      companyName: "SCS Consulting Group",
      requestType: "status_update",
      budgetAmount: null,
      deadlineDate: null,
      summary: "All planning files have been approved by the city.",
    };

    const result = verifyExtraction(input, optimisticAiOutput);

    expect(result.overallStatus).toBe("BLOCKED");
    expect(result.flags.some((f) => f.code === "PREMATURE_APPROVAL_CLAIM")).toBe(true);
    expect(result.safeReplyDraft.body).toContain("[YOUR CHECKED ANSWER FROM RAW SOURCE]");
  });

  it("flags UNVERIFIED_EMAIL and strips reply recipient when AI invents an email address", () => {
    const input: IntakeInput = {
      sourceChannel: "web_form",
      subject: "Contact form",
      senderHint: "",
      rawText: "Hello from Maple Ridge Logistics, please call us back next week about automation.",
    };

    const inventedEmailOutput: ExtractedFields = {
      senderName: null,
      senderEmail: "ceo@mapleridgelogistics.com", // Not present in rawText!
      companyName: "Maple Ridge Logistics",
      requestType: "service_inquiry",
      budgetAmount: null,
      deadlineDate: null,
      summary: "Maple Ridge Logistics requested a callback.",
    };

    const result = verifyExtraction(input, inventedEmailOutput);

    expect(result.overallStatus).toBe("NEEDS_HUMAN_CHECK");
    expect(result.flags.some((f) => f.code === "UNVERIFIED_EMAIL")).toBe(true);
    expect(result.safeReplyDraft.to).toBeNull();
  });

  it("explicitly flags missing email and missing company instead of letting blank fields look clean", () => {
    const input: IntakeInput = {
      sourceChannel: "email",
      subject: "Quick question",
      senderHint: "",
      rawText: "Hey can you help us connect our inbox to spreadsheets next month?",
    };

    const extracted = extractDeterministically(input);
    const result = verifyExtraction(input, extracted);

    expect(result.overallStatus).toBe("NEEDS_HUMAN_CHECK");
    const missingFields = result.flags
      .filter((f) => f.code === "MISSING_CRITICAL_FIELD")
      .map((f) => f.field);
    expect(missingFields).toContain("senderEmail");
    expect(missingFields).toContain("companyName");
  });

  it("produces the exact same idempotencyKey for duplicate webhook retries with different whitespace", () => {
    const first: IntakeInput = {
      sourceChannel: "email",
      subject: "Quote Request",
      senderHint: "alex@studio.ca",
      rawText: "Need   a quote for   2 offices by Dec 20.",
    };
    const duplicateRetry: IntakeInput = {
      sourceChannel: "email",
      subject: "  quote request ",
      senderHint: "ALEX@STUDIO.CA",
      rawText: "Need a quote for 2 offices by Dec 20.",
    };

    expect(computeIdempotencyKey(first)).toBe(computeIdempotencyKey(duplicateRetry));
  });
});
