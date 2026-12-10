import { beforeEach, describe, expect, it } from "vitest";
import {
  buildGmailIntakeQuery,
  fetchAndParseGmailMessage,
  listLabeledGmailMessageIds,
  stripHtmlToText,
} from "../integrations/gmail-inbox";
import { createGmailDraft } from "../integrations/google";
import type { PersistedIntakeRun } from "../persistence";
import { checkSlidingWindowLimit, resetRateLimitBuckets } from "../rate-limit";

function b64url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

describe("Ops Intake Integrator - Milestone 5 Gmail Inbox Capture & Public Rate Limit", () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it("scopes Gmail inbox query strictly to the dedicated Ops-Intake label and allows self-sent test emails", () => {
    const q = buildGmailIntakeQuery("Ops-Intake");
    expect(q).toBe("label:ops-intake -in:draft -in:spam -in:trash");
    expect(q).not.toContain("-in:sent");
  });

  it("resolves exact labelId (matching space or hyphen variants) and passes labelIds without thread-hiding -in:draft", async () => {
    const urls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const u = String(input);
      urls.push(u);
      if (u.endsWith("/labels")) {
        return new Response(
          JSON.stringify({ labels: [{ id: "Label_42", name: "Ops Intake" }] }),
          { status: 200 }
        );
      }
      if (u.endsWith("/profile")) {
        return new Response(JSON.stringify({ emailAddress: "businessjaysingh@gmail.com" }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ messages: [{ id: "msg-1", threadId: "t-1" }] }), {
        status: 200,
      });
    };

    const res = await listLabeledGmailMessageIds({
      accessToken: "tok",
      label: "Ops-Intake",
      fetchImpl: mockFetch,
    });

    expect(res.messages).toHaveLength(1);
    expect(res.labelName).toBe("Ops Intake");
    expect(res.connectedEmail).toBe("businessjaysingh@gmail.com");
    const msgListUrl = urls.find((u) => u.includes("/messages?"));
    expect(msgListUrl).toContain("labelIds=Label_42");
    expect(msgListUrl).not.toContain("-in%3Adraft");
  });

  it("reports connected Gmail account cleanly when Ops-Intake label does not exist yet", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const u = String(input);
      if (u.endsWith("/labels")) {
        return new Response(JSON.stringify({ labels: [{ id: "INBOX", name: "INBOX" }] }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ emailAddress: "businessjaysingh@gmail.com" }), {
        status: 200,
      });
    };

    await expect(
      listLabeledGmailMessageIds({
        accessToken: "tok",
        label: "Ops-Intake",
        fetchImpl: mockFetch,
      })
    ).rejects.toThrow(/businessjaysingh@gmail\.com/);
  });

  it("surfaces actionable 403 message when gmail.readonly scope is missing", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: { message: "Request had insufficient authentication scopes." } }), {
        status: 403,
      });

    await expect(
      listLabeledGmailMessageIds({
        accessToken: "tok",
        label: "Ops-Intake",
        fetchImpl: mockFetch,
      })
    ).rejects.toThrow(/gmail\.readonly/);
  });

  it("parses HTML-only email, prioritizes Reply-To over From, and extracts nested PDF attachments", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/attachments/att-pdf-1")) {
        return new Response(
          JSON.stringify({ data: Buffer.from("%PDF-fake-bytes").toString("base64url") }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: "msg-100",
          threadId: "thread-999",
          payload: {
            mimeType: "multipart/mixed",
            headers: [
              { name: "Subject", value: "Brand Deal Q1 Brief" },
              { name: "From", value: "Typeform <notifications@typeform.com>" },
              { name: "Reply-To", value: "Maya Chen <maya@luminalabs.io>" },
            ],
            parts: [
              {
                mimeType: "multipart/alternative",
                parts: [
                  {
                    mimeType: "text/html",
                    body: {
                      data: b64url("<div><p>Hey Jay,</p><p>Budget is $4,500 by 2026-12-22.</p></div>"),
                    },
                  },
                ],
              },
              {
                mimeType: "application/pdf",
                filename: "lumina-brief.pdf",
                body: { attachmentId: "att-pdf-1", size: 1200 },
              },
            ],
          },
        }),
        { status: 200 }
      );
    };

    const parsed = await fetchAndParseGmailMessage({
      accessToken: "tok",
      messageId: "msg-100",
      fetchImpl: mockFetch,
      pdfExtractor: async () => ({
        totalPages: 1,
        text: "Lumina Labs Inc. Campaign Brief - 1 YouTube integration + 2 IG Reels.",
      }),
    });

    expect(parsed.gmailMessageId).toBe("msg-100");
    expect(parsed.gmailThreadId).toBe("thread-999");
    expect(parsed.senderHint).toBe("Maya Chen <maya@luminalabs.io>");
    expect(parsed.attachmentFilename).toBe("lumina-brief.pdf");
    expect(parsed.rawText).toContain("Budget is $4,500 by 2026-12-22.");
    expect(parsed.rawText).toContain("ATTACHED PDF (lumina-brief.pdf)");
    expect(parsed.rawText).toContain("Lumina Labs Inc.");
  });

  it("strips script/style blocks cleanly when converting HTML email to plain text", () => {
    const clean = stripHtmlToText(
      "<style>body{color:red}</style><p>Hello &amp; welcome</p><br/><script>alert(1)</script><div>Budget: $5,000</div>"
    );
    expect(clean).toContain("Hello & welcome");
    expect(clean).toContain("Budget: $5,000");
    expect(clean).not.toContain("alert(1)");
    expect(clean).not.toContain("color:red");
  });

  it("attaches Gmail threadId when creating a reply draft for a live inbox email", async () => {
    let sentBody = "";
    const mockFetch: typeof fetch = async (_input, init) => {
      sentBody = String(init?.body || "");
      return new Response(JSON.stringify({ id: "r-threaded-1" }), { status: 200 });
    };

    const run: PersistedIntakeRun = {
      id: "run-1",
      workspace_id: "ws-1",
      owner_user_id: "u-1",
      idempotency_key: "idem-1",
      source_channel: "email",
      subject: "Brand Deal",
      sender_hint: "Maya <maya@luminalabs.io>",
      raw_text: "Budget $4,500",
      extracted_json: {
        senderName: "Maya",
        senderEmail: "maya@luminalabs.io",
        companyName: "Lumina Labs Inc.",
        requestType: "quote_request",
        budgetAmount: "$4,500",
        deadlineDate: "2026-12-22",
        summary: "Sponsorship brief",
      },
      status: "READY_TO_SYNC",
      sync_state: "PENDING",
      draft_reply_subject: "Re: Brand Deal",
      draft_reply_body: "Thanks Maya!",
      gmail_thread_id: "thread-999",
      created_at: "2026-12-09T20:00:00Z",
      verification_flags: [],
    };

    await createGmailDraft({ accessToken: "tok", run }, mockFetch);
    const parsed = JSON.parse(sentBody) as { message?: { threadId?: string } };
    expect(parsed.message?.threadId).toBe("thread-999");
  });

  it("enforces sliding-window rate limits and resets after window expires", () => {
    const t0 = 1_000_000;
    expect(checkSlidingWindowLimit({ key: "ip1", limit: 2, windowMs: 60_000, now: t0 }).allowed).toBe(true);
    expect(checkSlidingWindowLimit({ key: "ip1", limit: 2, windowMs: 60_000, now: t0 + 1000 }).allowed).toBe(true);
    const blocked = checkSlidingWindowLimit({ key: "ip1", limit: 2, windowMs: 60_000, now: t0 + 2000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // After window passes, requests are allowed again
    expect(
      checkSlidingWindowLimit({ key: "ip1", limit: 2, windowMs: 60_000, now: t0 + 61_000 }).allowed
    ).toBe(true);
  });
});
