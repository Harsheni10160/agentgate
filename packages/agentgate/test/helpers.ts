import { loadPolicy } from "../src/policy.js";
import { decide } from "../src/engine/index.js";
import type { Action, Decision } from "../src/types.js";

/** Default policy from the bundled template (no local agentgate.yaml). */
export const policy = loadPolicy("/nonexistent");

export const action = (tool: Action["tool"], input: string, target?: string): Action => ({
  tool,
  input,
  target,
  sessionId: "test",
  user: "test",
});

/** Decide with a fresh loop counter so tests never affect each other. */
export const run = (a: Action): Decision => decide(a, policy, new Map());
