import { afterEach, describe, expect, it, vi } from "vitest";
import { sendApproval } from "@/lib/slack";

const event = {
  project: "agentgate",
  session_id: "session-1",
  user: "Deva",
  tool: "sql",
  input: "DROP TABLE users",
  target: "prod-db",
  decision: "ask",
  rule: "sql.destructive",
  reason: "Destructive SQL operation",
  risk: "high",
} as const;

const approvalId = "00000000-0000-0000-0000-000000000000";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendApproval", () => {
  it("sends the approval message with the required fields and buttons", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, ts: "123.456" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await sendApproval(event, approvalId);

    expect(mockFetch).toHaveBeenCalledOnce();

    const request = mockFetch.mock.calls[0];
    const payload = JSON.parse(request[1].body as string);

    expect(payload.channel).toBe("test-channel");
    expect(payload.blocks[0].text.text).toBe("AgentGate approval needed");

    const fields = payload.blocks[1].fields.map((field: { text: string }) => field.text);

    expect(fields).toEqual([
      "*User*\nDeva",
      "*Tool*\nsql",
      "*Target*\nprod-db",
      "*Risk*\nhigh",
      "*Rule*\nsql.destructive",
    ]);

    const buttons = payload.blocks[3].elements;

    expect(buttons[0]).toMatchObject({
      action_id: "approve",
      value: approvalId,
      style: "primary",
    });

    expect(buttons[1]).toMatchObject({
      action_id: "deny",
      value: approvalId,
      style: "danger",
    });
  });

  it("truncates the command to 500 characters", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await sendApproval({ ...event, input: "a".repeat(600) }, approvalId);

    const payload = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    const command = payload.blocks[2].text.text;

    expect(command).toContain("a".repeat(500));
    expect(command).not.toContain("a".repeat(501));
  });

  it("throws when Slack environment variables are missing", async () => {
    await expect(sendApproval(event, approvalId)).rejects.toThrow(
      "Missing SLACK_BOT_TOKEN / SLACK_CHANNEL_ID",
    );
  });

  it("throws when Slack rejects the message", async () => {
    vi.stubEnv("SLACK_BOT_TOKEN", "test-token");
    vi.stubEnv("SLACK_CHANNEL_ID", "test-channel");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: false, error: "channel_not_found" }),
      }),
    );

    await expect(sendApproval(event, approvalId)).rejects.toThrow(
      "Slack message failed: channel_not_found",
    );
  });
});
