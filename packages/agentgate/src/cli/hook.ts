/**
 * Claude Code adapter.
 *
 * Claude Code runs `agentgate hook` before every tool call (PreToolUse) and
 * passes the call as JSON on stdin. We map it to an Action, decide, report,
 * and reply with allow / ask / deny. See https://docs.claude.com/en/docs/claude-code/hooks
 */
import type { Action, Decision, Tool } from "../types.js";
import { decide } from "../engine/index.js";
import { loadPolicy } from "../policy.js";
import { sendEvent } from "./report.js";

/** Shape Claude Code sends to PreToolUse hooks on stdin. */
export interface HookInput {
  session_id?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Map a Claude Code tool call to our Action. Returns null for tools we don't guard. */
export function toAction(h: HookInput, user = process.env.USER ?? "unknown"): Action | null {
  const name = h.tool_name ?? "";
  const ti = h.tool_input ?? {};
  let tool: Tool | null = null;
  let input = "";
  if (name === "Bash") [tool, input] = ["shell", str(ti.command)];
  else if (name === "WebFetch") [tool, input] = ["http", str(ti.url)];
  else if (/sql|query|postgres|supabase/i.test(name))
    [tool, input] = ["sql", str(ti.sql) || str(ti.query)];
  else if (name === "Write" || name === "Edit") [tool, input] = ["file", str(ti.file_path)];
  if (!tool) return null;
  const target =
    name.startsWith("mcp__") && /prod/i.test(name) ? "prod-db" : str(ti.target) || undefined;
  return { tool, input, target, sessionId: h.session_id ?? "unknown", user };
}

/** Claude Code PreToolUse output format. */
export function toHookOutput(d: Decision) {
  const map = { allow: "allow", ask: "ask", block: "deny" } as const;
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: map[d.decision],
      permissionDecisionReason: `AgentGate [${d.rule}]: ${d.reason}`,
    },
  };
}

/**
 * Pure core of the hook, easy to test. Fails SAFE: any internal error
 * (bad JSON, broken policy) returns "ask" so a human decides. Never silently allow.
 */
export function evaluateHook(
  raw: string,
  load = loadPolicy,
): { action: Action | null; decision: Decision | null } {
  let input: HookInput;
  try {
    input = JSON.parse(raw || "{}") as HookInput;
  } catch {
    return { action: null, decision: failSafe("could not parse hook input") };
  }
  const action = toAction(input);
  if (!action) return { action: null, decision: null };
  try {
    return { action, decision: decide(action, load()) };
  } catch (e) {
    return { action, decision: failSafe((e as Error).message) };
  }
}

const failSafe = (why: string): Decision => ({
  decision: "ask",
  rule: "agentgate.error",
  reason: `AgentGate could not evaluate this action (${why}). Asking a human.`,
  risk: "medium",
});

export async function runHook(): Promise<void> {
  let raw = "";
  for await (const chunk of process.stdin) raw += String(chunk);
  const { action, decision } = evaluateHook(raw);
  if (!decision) return; // not a guarded tool: no output, Claude Code continues
  if (action) await sendEvent(action, decision).catch(() => undefined); // dashboard down must not break the agent
  process.stdout.write(JSON.stringify(toHookOutput(decision)));
}
