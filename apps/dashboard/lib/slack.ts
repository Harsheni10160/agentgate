import type { EventRow } from "./events";

const SLACK_API_URL = "https://slack.com/api/chat.postMessage";

export async function sendApproval(event: EventRow, approvalId: string) {
  const token = process.env.SLACK_BOT_TOKEN;
  const channel = process.env.SLACK_CHANNEL_ID;

  if (!token || !channel) {
    throw new Error("Missing SLACK_BOT_TOKEN / SLACK_CHANNEL_ID");
  }

  const command = event.input.slice(0, 500);
  const target = event.target ?? "—";

  const payload = {
    channel,
    text: `AgentGate approval needed: ${event.tool} for ${target}`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "AgentGate approval needed",
        },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*User*\n${event.user}` },
          { type: "mrkdwn", text: `*Tool*\n${event.tool}` },
          { type: "mrkdwn", text: `*Target*\n${target}` },
          { type: "mrkdwn", text: `*Risk*\n${event.risk}` },
          { type: "mrkdwn", text: `*Rule*\n${event.rule}` },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Command*\n\`\`\`${command}\`\`\``,
        },
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "Approve" },
            style: "primary",
            action_id: "approve",
            value: approvalId,
          },
          {
            type: "button",
            text: { type: "plain_text", text: "Deny" },
            style: "danger",
            action_id: "deny",
            value: approvalId,
          },
        ],
      },
    ],
  };

  const response = await fetch(SLACK_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(`Slack message failed: ${result.error ?? response.statusText}`);
  }

  return result;
}
