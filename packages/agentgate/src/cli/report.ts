/**
 * Best-effort event reporting to the dashboard API.
 * Never throws into the agent's path: callers swallow errors (see ADR 0002).
 */
import type { Action, Decision } from "../types.js";

/** API-1: send each decision to the dashboard backend. No-op if not configured. */
export async function sendEvent(a: Action, d: Decision): Promise<void> {
  const url = process.env.AGENTGATE_API_URL;
  if (!url) return;
  await fetch(`${url}/api/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-agentgate-key": process.env.AGENTGATE_PROJECT_KEY ?? "",
    },
    body: JSON.stringify({ ...a, ...d }),
    signal: AbortSignal.timeout(1500),
  });
}
