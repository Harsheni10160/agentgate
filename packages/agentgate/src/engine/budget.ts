/**
 * Loop breaker.
 *
 * Counts identical actions per session and blocks once `rules.budget.max_repeats`
 * is exceeded. The store is injected so tests stay isolated. The default store is
 * in-memory; persisting it across hook processes is tracked in ENG-7.
 */
import type { Action, Decision, Policy } from "../types.js";

// In-memory for one process. Hook runs per call, so persistence (file/API) is ENG-7.
const seen = new Map<string, number>();

/** ENG-7: stop a session repeating the same action too many times. */
export function checkBudget(a: Action, policy: Policy, store = seen): Decision | null {
  const key = `${a.sessionId}::${a.tool}::${a.input}`;
  const n = (store.get(key) ?? 0) + 1;
  store.set(key, n);
  if (n > policy.rules.budget.max_repeats)
    return {
      decision: "block",
      rule: "budget.loop",
      reason: `Same action repeated ${n} times`,
      risk: "medium",
    };
  return null;
}
