/**
 * SLK-2: secure Slack interactive button handler helpers.
 *
 * Verifies Slack v0 HMAC-SHA256 signatures over the raw request body before any
 * payload parsing, validates `block_actions` payloads, and atomically records
 * approve/deny decisions in Supabase with project scoping and deadline checks.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  decideApproval,
  isValidUuid,
  NO_STORE_HEADERS,
  type ApprovalAction,
} from "@/lib/approvals";
import { clean, MAX_SHORT } from "@/lib/events";

export const SLACK_REPLAY_WINDOW_SECONDS = 5 * 60;

export type SlackDecisionAction = ApprovalAction;

export interface ParsedSlackAction {
  action: SlackDecisionAction;
  approvalId: string;
  decidedBy: string;
}

export interface SlackActionDeps {
  now?: () => number;
}

function jsonError(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Verify Slack v0 HMAC-SHA256 signature and 5-minute replay window against raw request text.
 * Fails closed (returns false) on missing secret, missing headers, or malformed timestamps.
 */
export function verifySlackSignature(
  rawBody: string,
  headers: Headers,
  nowMs: number = Date.now(),
): boolean {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) return false;

  const timestampHeader = headers.get("x-slack-request-timestamp");
  const signatureHeader = headers.get("x-slack-signature");
  if (!timestampHeader || !signatureHeader) return false;

  if (!/^\d+$/.test(timestampHeader)) return false;
  const timestampSeconds = Number.parseInt(timestampHeader, 10);
  if (!Number.isSafeInteger(timestampSeconds)) return false;

  const nowSeconds = Math.floor(nowMs / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > SLACK_REPLAY_WINDOW_SECONDS) {
    return false;
  }

  const baseString = `v0:${timestampHeader}:${rawBody}`;
  const expectedSignature =
    "v0=" + createHmac("sha256", signingSecret).update(baseString, "utf8").digest("hex");

  const actualBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expectedSignature, "utf8");
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Parse form-encoded Slack `block_actions` payload after signature verification.
 * Accepts only `approve` / `deny` actions with a valid UUID approval ID.
 */
export function parseSlackActionPayload(
  rawBody: string,
): { ok: true; data: ParsedSlackAction } | { ok: false; error: string } {
  const params = new URLSearchParams(rawBody);
  const payloads = params.getAll("payload");
  if (payloads.length !== 1 || !payloads[0]) {
    return { ok: false, error: "missing payload field" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(payloads[0]);
  } catch {
    return { ok: false, error: "payload must be valid JSON" };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "payload must be a JSON object" };
  }

  if (parsed.type !== "block_actions") {
    return { ok: false, error: "unsupported interaction type" };
  }

  if (!Array.isArray(parsed.actions) || parsed.actions.length === 0) {
    return { ok: false, error: "missing actions" };
  }

  const firstAction = parsed.actions[0];
  if (!isPlainObject(firstAction)) {
    return { ok: false, error: "invalid action entry" };
  }

  const actionId = firstAction.action_id;
  if (actionId !== "approve" && actionId !== "deny") {
    return { ok: false, error: "unsupported action" };
  }

  const approvalId = firstAction.value;
  if (typeof approvalId !== "string" || !isValidUuid(approvalId)) {
    return { ok: false, error: "invalid approval id" };
  }

  if (!isPlainObject(parsed.user)) {
    return { ok: false, error: "missing user" };
  }

  const rawName = typeof parsed.user.name === "string" ? parsed.user.name.trim() : "";
  const rawId = typeof parsed.user.id === "string" ? parsed.user.id.trim() : "";
  const actor = rawName || rawId;
  if (!actor) {
    return { ok: false, error: "missing user identifier" };
  }

  return {
    ok: true,
    data: {
      action: actionId,
      approvalId,
      decidedBy: clean(actor, MAX_SHORT),
    },
  };
}

/** POST /api/slack/actions handler. */
export async function handleSlackAction(
  req: Request,
  deps: SlackActionDeps = {},
): Promise<NextResponse> {
  const rawBody = await req.text();
  const nowFn = deps.now ?? Date.now;

  if (!verifySlackSignature(rawBody, req.headers, nowFn())) {
    return jsonError(401, "unauthorized");
  }

  const parsed = parseSlackActionPayload(rawBody);
  if (!parsed.ok) {
    return jsonError(400, parsed.error);
  }

  const { action, approvalId, decidedBy } = parsed.data;

  try {
    const result = await decideApproval(approvalId, action, decidedBy, { now: nowFn });
    if (!result.ok) {
      if (result.reason === "not_found") return jsonError(404, "approval not found");
      if (result.reason === "expired") return jsonError(409, "approval has expired");
      if (result.reason === "already_decided") {
        return jsonError(409, "approval already decided or expired");
      }
      return jsonError(400, "invalid approval request");
    }

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (e) {
    console.error(
      "[api/slack/actions] action handling failed:",
      e instanceof Error ? e.message : e,
    );
    return jsonError(500, "failed to process slack action");
  }
}
