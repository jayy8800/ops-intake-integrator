import { describe, expect, it } from "vitest";
import { extractDeterministically } from "../extractor";
import {
  buildFlagInsertRows,
  buildIntakeRunInsertRow,
  buildWorkspaceName,
  saveVerifiedIntakeRun,
} from "../persistence";
import { verifyExtraction } from "../verifier";

describe("Ops Intake Integrator - Milestone 2 Persistence & RLS Scoping", () => {
  it("tags every intake_run and verification_flag row with owner_user_id and workspace_id for RLS", () => {
    const input = {
      sourceChannel: "email" as const,
      subject: "Quote inquiry",
      senderHint: "Alex <alex@northstar.ca>",
      rawText: "Need HVAC quote for our Mississauga office. Hearing is still pending review.",
    };
    const verified = verifyExtraction(input, {
      senderName: "Alex",
      senderEmail: "alex@northstar.ca",
      companyName: "Northstar Mechanical Inc.",
      requestType: "quote_request",
      budgetAmount: "$99,000",
      deadlineDate: null,
      summary: "Client approved $99,000 deal.",
    });

    const runRow = buildIntakeRunInsertRow({
      workspaceId: "ws-111",
      ownerUserId: "user-abc",
      input,
      verified,
    });
    expect(runRow.owner_user_id).toBe("user-abc");
    expect(runRow.workspace_id).toBe("ws-111");
    expect(runRow.status).toBe("BLOCKED");
    expect(runRow.idempotency_key).toBe(verified.idempotencyKey);

    const flagRows = buildFlagInsertRows({
      runId: "run-999",
      workspaceId: "ws-111",
      ownerUserId: "user-abc",
      flags: verified.flags,
    });
    expect(flagRows.length).toBeGreaterThanOrEqual(2);
    expect(flagRows.every((r) => r.owner_user_id === "user-abc" && r.workspace_id === "ws-111")).toBe(
      true
    );
  });

  it("deduplicates repeated webhook submissions by idempotency_key without inserting a second row", async () => {
    const insertedRuns: unknown[] = [];
    const insertedFlags: unknown[] = [];

    const mockSupabase = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              limit: async () =>
                table === "intake_runs"
                  ? { data: [{ id: "existing-run-42" }], error: null }
                  : { data: [], error: null },
            }),
          }),
        }),
        insert: (payload: unknown) => {
          if (table === "intake_runs") insertedRuns.push(payload);
          if (table === "verification_flags") insertedFlags.push(payload);
          return {
            select: () => ({
              single: async () => ({ data: { id: "new-run" }, error: null }),
            }),
          };
        },
      }),
    };

    const input = {
      sourceChannel: "email" as const,
      subject: "Warehouse quote",
      senderHint: "Rachel <rachel@northstar.ca>",
      rawText: "Hi, budget is $12,000 for Northstar Mechanical Inc. rachel@northstar.ca",
    };
    const verified = verifyExtraction(input, extractDeterministically(input));

    const outcome = await saveVerifiedIntakeRun(mockSupabase as never, {
      workspaceId: "ws-111",
      ownerUserId: "user-abc",
      input,
      verified,
    });

    expect(outcome).toEqual({ runId: "existing-run-42", deduplicated: true });
    expect(insertedRuns).toHaveLength(0);
    expect(insertedFlags).toHaveLength(0);
  });

  it("derives a clean workspace name from user email", () => {
    expect(buildWorkspaceName("jay@company.ca")).toBe("jay's Ops Workspace");
    expect(buildWorkspaceName(null)).toBe("My Operations Workspace");
  });
});
