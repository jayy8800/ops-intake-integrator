import { afterEach, describe, expect, it } from "vitest";
import {
  appendSheetRow,
  buildRawGmailDraftMessage,
  createGmailDraft,
  getGoogleOAuthConfig,
} from "../integrations/google";
import type { PersistedIntakeRun } from "../persistence";

function makeSampleRun(overrides: Partial<PersistedIntakeRun> = {}): PersistedIntakeRun {
  return {
    id: "run-12345678-abcd",
    workspace_id: "ws-1",
    owner_user_id: "user-1",
    idempotency_key: "idem-001",
    source_channel: "email",
    subject: "Quote",
    sender_hint: "Rachel <rachel@northstar.ca>",
    raw_text: "Need HVAC quote for $18,500",
    extracted_json: {
      senderName: "Rachel",
      senderEmail: "rachel@northstar.ca",
      companyName: "Northstar Mechanical Inc.",
      requestType: "quote_request",
      budgetAmount: "$18,500",
      deadlineDate: "2026-12-20",
      summary: "=CMD('calc') test summary",
    },
    status: "READY_TO_SYNC",
    sync_state: "PENDING",
    draft_reply_subject: "Re: Quote\r\nBcc: attacker@evil.com",
    draft_reply_body: "Thanks for reaching out.",
    created_at: "2026-12-09T12:00:00Z",
    verification_flags: [],
    ...overrides,
  };
}

describe("Ops Intake Integrator - Milestone 3 Google Adapter", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns null config when Google env vars are missing or placeholders", () => {
    delete process.env.GOOGLE_CLIENT_ID;
    expect(getGoogleOAuthConfig()).toBeNull();

    process.env.GOOGLE_CLIENT_ID = "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    process.env.GOOGLE_REFRESH_TOKEN = "refresh";
    process.env.GOOGLE_SHEET_ID = "sheet";
    expect(getGoogleOAuthConfig()).toBeNull();
  });

  it("strips CRLF characters from Gmail draft headers and omits To when null", () => {
    const rawB64 = buildRawGmailDraftMessage({
      to: "user@example.com\r\nCc: leak@evil.com",
      subject: "Hello\r\nBcc: evil@evil.com",
      body: "Safe body",
    });
    const decoded = Buffer.from(rawB64, "base64url").toString("utf8");
    expect(decoded).toContain("To: user@example.com Cc: leak@evil.com\r\n");
    expect(decoded).toContain("Subject: Hello Bcc: evil@evil.com\r\n");
    expect(decoded).not.toContain("\r\nBcc:");
    expect(decoded).not.toContain("\r\nCc:");

    const noTo = Buffer.from(
      buildRawGmailDraftMessage({ to: null, subject: "Missing recipient", body: "Draft" }),
      "base64url"
    ).toString("utf8");
    expect(noTo).not.toContain("To:");
  });

  it("calls Sheets append with valueInputOption=RAW to block formula injection", async () => {
    let calledUrl = "";
    let calledBody = "";

    const mockFetch: typeof fetch = async (input, init) => {
      calledUrl = String(input);
      calledBody = String(init?.body || "");
      return new Response(JSON.stringify({ updates: { updatedRange: "Intake!A2:J2" } }), {
        status: 200,
      });
    };

    const res = await appendSheetRow(
      {
        accessToken: "tok",
        sheetId: "sheet-1",
        sheetTab: "Intake",
        run: makeSampleRun(),
      },
      mockFetch
    );

    expect(calledUrl).toContain("valueInputOption=RAW");
    expect(calledUrl).toContain("insertDataOption=INSERT_ROWS");
    expect(calledBody).toContain("=CMD('calc') test summary");
    expect(res.updatedRange).toBe("Intake!A2:J2");
  });

  it("calls Gmail drafts endpoint ONLY and never messages/send", async () => {
    let calledUrl = "";
    const mockFetch: typeof fetch = async (input) => {
      calledUrl = String(input);
      return new Response(JSON.stringify({ id: "r-draft-99" }), { status: 200 });
    };

    const res = await createGmailDraft(
      {
        accessToken: "tok",
        run: makeSampleRun(),
      },
      mockFetch
    );

    expect(calledUrl).toBe("https://gmail.googleapis.com/gmail/v1/users/me/drafts");
    expect(calledUrl).not.toContain("/messages/send");
    expect(res.draftId).toBe("r-draft-99");
  });

  it("omits To header in Gmail draft when senderEmail is flagged as unverified", async () => {
    let sentRaw = "";
    const mockFetch: typeof fetch = async (_input, init) => {
      const parsed = JSON.parse(String(init?.body || "{}")) as { message?: { raw?: string } };
      sentRaw = parsed.message?.raw || "";
      return new Response(JSON.stringify({ id: "r-draft-flagged" }), { status: 200 });
    };

    await createGmailDraft(
      {
        accessToken: "tok",
        run: makeSampleRun({
          verification_flags: [
            {
              id: "flag-1",
              code: "UNVERIFIED_EMAIL",
              severity: "warn",
              field: "senderEmail",
              message: "Not in source text",
            },
          ],
        }),
      },
      mockFetch
    );

    const decoded = Buffer.from(sentRaw, "base64url").toString("utf8");
    expect(decoded).not.toContain("To:");
  });

  it("quotes Google Sheet tab names with spaces cleanly", async () => {
    let calledUrl = "";
    const mockFetch: typeof fetch = async (input) => {
      calledUrl = String(input);
      return new Response(JSON.stringify({ updates: { updatedRange: "'Ops Intake'!A2:J2" } }), {
        status: 200,
      });
    };

    await appendSheetRow(
      {
        accessToken: "tok",
        sheetId: "sheet-1",
        sheetTab: "Ops Intake",
        run: makeSampleRun(),
      },
      mockFetch
    );

    expect(decodeURIComponent(calledUrl)).toContain("'Ops Intake'!A:J:append");
  });
});
