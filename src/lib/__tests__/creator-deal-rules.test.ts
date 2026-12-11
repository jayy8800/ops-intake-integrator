import { describe, expect, it, vi } from "vitest";
import { analyzeCreatorDeal } from "../creator-deal-rules";
import { createAirtableDealRecord, postSlackDealAlert } from "../integrations/destinations";
import type { PersistedIntakeRun } from "../persistence";
import { verifyExtraction } from "../verifier";

describe("creator-deal-rules & exclusivity/scope guardrails", () => {
  it("computes 20% agency commission split and extracts deliverables, usage rights, and payment terms", () => {
    const raw =
      "We would love to book 1 dedicated YouTube integration + 2 IG Stories with 60-day paid usage rights. Gross offer is $4,500 USD (Net 30) targeting 2026-12-22.";
    const terms = analyzeCreatorDeal(raw, "$4,500 USD", "Lumina Skin Co.");

    expect(terms.deliverables).toMatch(/1 dedicated YouTube integration \+ 2 IG Stories/i);
    expect(terms.usageRights).toMatch(/60-day paid usage rights/i);
    expect(terms.paymentTerms).toMatch(/Net 30/i);
    expect(terms.grossNumeric).toBe(4500);
    expect(terms.agencyCutFormatted).toBe("$900");
    expect(terms.creatorNetFormatted).toBe("$3,600");
    expect(terms.exclusivityConflict).toBeNull();
    expect(terms.hasPerpetualUsageRisk).toBe(false);
    expect(terms.hasAiLikenessClause).toBe(false);
  });

  it("blocks competing brand deal overlapping an active skincare exclusivity window", () => {
    const res = verifyExtraction(
      {
        sourceChannel: "email",
        playbook: "creator_agency",
        subject: "Q1 Serum Launch - Glow Botanics",
        senderHint: "Chloe Park <chloe@glowbotanics.co>",
        rawText:
          "Hi team, Glow Botanics wants 2 TikTok videos + 1 IG Reel at $6,500 USD (Net 60) with 30-day skincare exclusivity and perpetual usage rights including AI likeness rights by 2027-01-10. Contact chloe@glowbotanics.co.",
      },
      {
        senderName: "Chloe Park",
        senderEmail: "chloe@glowbotanics.co",
        companyName: "Glow Botanics",
        requestType: "quote_request",
        budgetAmount: "$6,500",
        deadlineDate: "2027-01-10",
        summary: "Glow Botanics offered $6,500 for 2 TikToks and 1 IG Reel.",
      }
    );

    expect(res.overallStatus).toBe("BLOCKED");
    expect(res.flags.some((f) => f.code === "EXCLUSIVITY_CONFLICT")).toBe(true);
    expect(res.flags.some((f) => f.code === "USAGE_RIGHTS_SCOPE_RISK")).toBe(true);
    expect(res.flags.some((f) => f.code === "AI_LIKENESS_CLAUSE")).toBe(true);
    expect(res.extracted.creatorTerms?.agencyCutFormatted).toBe("$1,300");
    expect(res.safeReplyDraft.body).toContain("CONFIRM ALTERNATE CREATOR OR WINDOW");
  });

  it("refuses Airtable writes for BLOCKED runs and posts clean Slack alerts", async () => {
    const blockedRun = {
      id: "run-1",
      workspace_id: "ws-1",
      owner_user_id: "u-1",
      idempotency_key: "abc123",
      source_channel: "email",
      subject: "Glow Botanics",
      sender_hint: "chloe@glowbotanics.co",
      raw_text: "test",
      status: "BLOCKED",
      extracted_json: {
        senderName: "Chloe Park",
        senderEmail: "chloe@glowbotanics.co",
        companyName: "Glow Botanics",
        requestType: "quote_request",
        budgetAmount: "$6,500",
        deadlineDate: "2027-01-10",
        summary: "Blocked deal",
      },
      verification_flags: [
        {
          id: "f1",
          code: "EXCLUSIVITY_CONFLICT",
          severity: "block",
          field: "exclusivity",
          message: "Overlaps active skincare exclusivity with Lumina Skin Co.",
        },
      ],
      draft_reply_subject: "Re: Glow Botanics",
      draft_reply_body: "Hi",
      sync_state: "PENDING",
      created_at: new Date().toISOString(),
      sync_events: [],
    } as PersistedIntakeRun;

    await expect(
      createAirtableDealRecord({
        config: { apiKey: "pat_test", baseId: "appTest", tableName: "Deals" },
        run: blockedRun,
      })
    ).rejects.toThrow(/BLOCKED/);

    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const slackRes = await postSlackDealAlert({
      webhookUrl: "https://hooks.slack.com/services/T00/B00/XXX",
      run: blockedRun,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(slackRes.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body.text).toContain("[BLOCKED]");
    expect(body.text).toContain("Overlaps active skincare exclusivity");
  });
});
