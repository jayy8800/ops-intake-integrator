import { describe, expect, it } from "vitest";
import { extractWithAiOrFallback } from "../ai-extractor";
import { extractDeterministically } from "../extractor";
import type { IntakeInput } from "../schemas";
import { verifyExtraction } from "../verifier";

const PDF_STYLE_INPUT: IntakeInput = {
  sourceChannel: "pdf_text",
  playbook: "b2b_quotes",
  subject: "sample-hvac-quote",
  senderHint: "Rachel Kim (rachel@northstarmech.ca)",
  rawText: [
    "REQUEST FOR QUOTE - COMMERCIAL HVAC RETROFIT",
    "Date: 2026-12-09",
    "Company: Northstar Mechanical Inc.",
    "Contact: Rachel Kim <rachel@northstarmech.ca>",
    "Budget: $18,500 CAD",
    "Target Deadline: 2026-12-20",
  ].join("\n"),
};

describe("Ops Intake Integrator - Milestone 4 AI Extractor + Fallback", () => {
  it("prioritizes Target Deadline over document header Date in deterministic extraction", () => {
    const extracted = extractDeterministically(PDF_STYLE_INPUT);
    expect(extracted.senderName).toBe("Rachel Kim");
    expect(extracted.companyName).toBe("Northstar Mechanical Inc.");
    expect(extracted.budgetAmount).toBe("$18,500");
    expect(extracted.deadlineDate).toBe("2026-12-20");
  });

  it("uses deterministic rules cleanly when GEMINI_API_KEY is not configured", async () => {
    const res = await extractWithAiOrFallback(PDF_STYLE_INPUT, { apiKey: null });
    expect(res.engine).toBe("deterministic_rules");
    expect(res.extracted.deadlineDate).toBe("2026-12-20");
  });

  it("parses strict Gemini 2.5 Flash structured JSON and passes deterministic verification", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      senderName: "Rachel Kim",
                      senderEmail: "rachel@northstarmech.ca",
                      companyName: "Northstar Mechanical Inc.",
                      requestType: "quote_request",
                      budgetAmount: "$18,500",
                      deadlineDate: "2026-12-20",
                      summary: "Commercial HVAC retrofit quote request for $18,500.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );

    const res = await extractWithAiOrFallback(PDF_STYLE_INPUT, {
      apiKey: "fake-key-for-test",
      fetchImpl: mockFetch,
    });

    expect(res.engine).toBe("gemini_flash");
    const verified = verifyExtraction(PDF_STYLE_INPUT, res.extracted);
    expect(verified.overallStatus).toBe("READY_TO_SYNC");
    expect(verified.flags).toHaveLength(0);
  });

  it("still blocks a hallucinated Gemini response at the deterministic verification gate", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      senderName: "Rachel Kim",
                      senderEmail: "rachel@northstarmech.ca",
                      companyName: "Northstar Mechanical Inc.",
                      requestType: "quote_request",
                      budgetAmount: "$99,000",
                      deadlineDate: "2026-12-20",
                      summary: "Quote request for $99,000.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );

    const res = await extractWithAiOrFallback(PDF_STYLE_INPUT, {
      apiKey: "fake-key-for-test",
      fetchImpl: mockFetch,
    });

    expect(res.engine).toBe("gemini_flash");
    const verified = verifyExtraction(PDF_STYLE_INPUT, res.extracted);
    expect(verified.overallStatus).toBe("BLOCKED");
    expect(verified.flags.some((f) => f.code === "HALLUCINATED_AMOUNT")).toBe(true);
  });

  it("falls back across configured Gemini models and then cleanly to deterministic rules on HTTP 503", async () => {
    const calledModels: string[] = [];
    const failingFetch: typeof fetch = async (input) => {
      calledModels.push(String(input));
      return new Response("Service unavailable", { status: 503 });
    };

    const res = await extractWithAiOrFallback(PDF_STYLE_INPUT, {
      apiKey: "fake-key-for-test",
      models: ["gemini-3.5-flash-lite", "gemini-3.8-flash"],
      fetchImpl: failingFetch,
    });

    expect(calledModels).toHaveLength(2);
    expect(calledModels[0]).toContain("gemini-3.5-flash-lite");
    expect(calledModels[1]).toContain("gemini-3.8-flash");
    expect(res.engine).toBe("deterministic_rules");
    expect(res.fallbackReason).toContain("503");
    expect(res.extracted.companyName).toBe("Northstar Mechanical Inc.");
    expect(res.extracted.deadlineDate).toBe("2026-12-20");
  });
});
