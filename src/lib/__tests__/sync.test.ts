import { describe, expect, it } from "vitest";
import type { PersistedIntakeRun } from "../persistence";
import { createGoogleSyncGateway, executeSyncForRun, type SyncGateway } from "../sync";

function makeRun(overrides: Partial<PersistedIntakeRun> = {}): PersistedIntakeRun {
  return {
    id: "run-99887766-1122",
    workspace_id: "ws-1",
    owner_user_id: "user-1",
    idempotency_key: "idem-abc123",
    source_channel: "email",
    subject: "HVAC Quote",
    sender_hint: "Rachel <rachel@northstar.ca>",
    raw_text: "Need quote for $18,500",
    extracted_json: {
      senderName: "Rachel",
      senderEmail: "rachel@northstar.ca",
      companyName: "Northstar Mechanical Inc.",
      requestType: "quote_request",
      budgetAmount: "$18,500",
      deadlineDate: "2026-12-20",
      summary: "HVAC quote request",
    },
    status: "READY_TO_SYNC",
    sync_state: "PENDING",
    draft_reply_subject: "Re: HVAC Quote",
    draft_reply_body: "Thanks for reaching out.",
    created_at: "2026-12-09T12:00:00Z",
    verification_flags: [],
    ...overrides,
  };
}

describe("Ops Intake Integrator - Milestone 3 Sync Orchestrator & Retry", () => {
  it("runs in dry_run mode when Google OAuth2 config is null", async () => {
    const gateway = createGoogleSyncGateway(null);
    const outcome = await executeSyncForRun(makeRun(), gateway);

    expect(outcome.mode).toBe("dry_run");
    expect(outcome.syncState).toBe("SYNCED");
    expect(outcome.sheetRowRange).toContain("dry-run:");
    expect(outcome.gmailDraftId).toContain("dry-run:draft-");
    expect(outcome.events).toHaveLength(2);
    expect(outcome.events.every((e) => e.mode === "dry_run" && e.status === "SUCCESS")).toBe(true);
  });

  it("hard-skips Google Sheets on BLOCKED runs while still creating Gmail draft", async () => {
    let sheetCalled = false;
    const gateway: SyncGateway = {
      mode: "live",
      sheetTab: "Intake",
      appendSheet: async () => {
        sheetCalled = true;
        return { updatedRange: "Intake!A2:J2" };
      },
      createDraft: async () => ({ draftId: "draft-blocked-review" }),
    };

    const outcome = await executeSyncForRun(makeRun({ status: "BLOCKED" }), gateway);

    expect(sheetCalled).toBe(false);
    expect(outcome.sheetRowRange).toBeNull();
    expect(outcome.gmailDraftId).toBe("draft-blocked-review");
    expect(outcome.syncState).toBe("SYNCED");
    expect(outcome.events[0]).toMatchObject({
      target: "google_sheets",
      status: "SKIPPED_BLOCKED",
    });
    expect(outcome.events[1]).toMatchObject({
      target: "gmail_draft",
      status: "SUCCESS",
    });
  });

  it("records PARTIAL on single-target failure and skips already-synced target on retry", async () => {
    let sheetCalls = 0;
    let gmailCalls = 0;

    const failingGmailGateway: SyncGateway = {
      mode: "live",
      sheetTab: "Intake",
      appendSheet: async () => {
        sheetCalls += 1;
        return { updatedRange: "Intake!A5:J5" };
      },
      createDraft: async () => {
        gmailCalls += 1;
        throw new Error("Gmail 503 temporary unavailable");
      },
    };

    const firstAttempt = await executeSyncForRun(makeRun(), failingGmailGateway);
    expect(firstAttempt.syncState).toBe("PARTIAL");
    expect(firstAttempt.sheetRowRange).toBe("Intake!A5:J5");
    expect(firstAttempt.gmailDraftId).toBeNull();
    expect(firstAttempt.lastSyncError).toContain("Gmail 503");
    expect(sheetCalls).toBe(1);
    expect(gmailCalls).toBe(1);

    // Retry with persisted sheetRowRange: Sheets MUST NOT be called again
    const recoveredGateway: SyncGateway = {
      mode: "live",
      sheetTab: "Intake",
      appendSheet: async () => {
        sheetCalls += 1;
        return { updatedRange: "Intake!A6:J6" };
      },
      createDraft: async () => {
        gmailCalls += 1;
        return { draftId: "draft-recovered-1" };
      },
    };

    const retryRun = makeRun({
      sync_state: firstAttempt.syncState,
      sheet_row_range: firstAttempt.sheetRowRange,
      sheet_synced_at: firstAttempt.sheetSyncedAt,
      gmail_draft_id: firstAttempt.gmailDraftId,
    });

    const secondAttempt = await executeSyncForRun(retryRun, recoveredGateway);
    expect(sheetCalls).toBe(1); // Still 1: Sheets was skipped idempotently!
    expect(gmailCalls).toBe(2);
    expect(secondAttempt.syncState).toBe("SYNCED");
    expect(secondAttempt.sheetRowRange).toBe("Intake!A5:J5");
    expect(secondAttempt.gmailDraftId).toBe("draft-recovered-1");
    expect(secondAttempt.lastSyncError).toBeNull();
    expect(secondAttempt.events[0]).toMatchObject({
      target: "google_sheets",
      status: "SKIPPED_ALREADY_SYNCED",
    });
    expect(secondAttempt.events[1]).toMatchObject({
      target: "gmail_draft",
      status: "SUCCESS",
    });
  });

  it("upgrades earlier dry-run refs to real Google Sheets and Gmail Draft when live gateway is enabled", async () => {
    let sheetCalls = 0;
    let gmailCalls = 0;

    const liveGateway: SyncGateway = {
      mode: "live",
      sheetTab: "Intake",
      appendSheet: async () => {
        sheetCalls += 1;
        return { updatedRange: "'Intake'!A9:J9" };
      },
      createDraft: async () => {
        gmailCalls += 1;
        return { draftId: "r-live-999" };
      },
    };

    const dryRunPersisted = makeRun({
      sync_state: "SYNCED",
      sheet_row_range: "dry-run:Intake!A1-idem-a",
      gmail_draft_id: "dry-run:draft-run-9988",
    });

    const outcome = await executeSyncForRun(dryRunPersisted, liveGateway);
    expect(sheetCalls).toBe(1);
    expect(gmailCalls).toBe(1);
    expect(outcome.syncState).toBe("SYNCED");
    expect(outcome.sheetRowRange).toBe("'Intake'!A9:J9");
    expect(outcome.gmailDraftId).toBe("r-live-999");
  });
});
