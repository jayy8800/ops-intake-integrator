import { describe, expect, it } from "vitest";
import {
  generateWebhookKey,
  hashWebhookKey,
  isValidWebhookKeyFormat,
  lookupActiveWebhookKey,
  WEBHOOK_KEY_PREFIX,
} from "../webhook-keys";

describe("Ops Intake Integrator - Milestone 3 Webhook Keys", () => {
  it("generates prefixed secrets and deterministic SHA-256 hashes", () => {
    const generated = generateWebhookKey();
    expect(generated.plaintext.startsWith(WEBHOOK_KEY_PREFIX)).toBe(true);
    expect(generated.prefix).toBe(generated.plaintext.slice(0, 15));
    expect(generated.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashWebhookKey(generated.plaintext)).toBe(generated.hash);
    expect(isValidWebhookKeyFormat(generated.plaintext)).toBe(true);
  });

  it("rejects malformed or missing webhook keys before hitting database", async () => {
    expect(isValidWebhookKeyFormat("")).toBe(false);
    expect(isValidWebhookKeyFormat("bad_prefix_1234567890123456")).toBe(false);
    expect(isValidWebhookKeyFormat("oii_wh_short")).toBe(false);

    let queried = false;
    const mockAdmin = {
      from: () => {
        queried = true;
        return {};
      },
    };
    const res = await lookupActiveWebhookKey(mockAdmin as never, "invalid");
    expect(res).toBeNull();
    expect(queried).toBe(false);
  });

  it("looks up active keys by SHA-256 hash and never queries plaintext", async () => {
    const generated = generateWebhookKey();
    let queriedHash = "";

    const mockAdmin = {
      from: () => ({
        select: () => ({
          eq: (_col: string, val: string) => {
            queriedHash = val;
            return {
              is: () => ({
                maybeSingle: async () => ({
                  data: { id: "key-1", workspace_id: "ws-1", owner_user_id: "user-1" },
                  error: null,
                }),
              }),
            };
          },
        }),
        update: () => ({
          eq: async () => ({ error: null }),
        }),
      }),
    };

    const match = await lookupActiveWebhookKey(mockAdmin as never, generated.plaintext);
    expect(queriedHash).toBe(generated.hash);
    expect(queriedHash).not.toBe(generated.plaintext);
    expect(match).toEqual({
      id: "key-1",
      workspaceId: "ws-1",
      ownerUserId: "user-1",
    });
  });
});
