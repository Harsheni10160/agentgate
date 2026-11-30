/**
 * Secret exfiltration rule.
 *
 * Blocks a command only when it BOTH touches a secret (sensitive file or
 * *_KEY / *_SECRET / *_TOKEN env var) AND talks to a host outside
 * `rules.secrets.allowed_domains`. Reading a secret locally is allowed.
 */
import type { Decision, Policy } from "../types.js";

const NETWORK = /\b(curl|wget|nc|netcat|scp|ftp)\b|https?:\/\//i;

/** ENG-4: block reading a secret AND sending it to an unknown domain. */
export function checkSecrets(cmd: string, policy: Policy): Decision | null {
  const s = policy.rules.secrets;
  const touchesSecret =
    s.sensitive_files.some((f) => cmd.includes(f)) || /\$\{?[A-Z_]*(KEY|SECRET|TOKEN)/.test(cmd);
  if (!touchesSecret || !NETWORK.test(cmd)) return null;
  const hosts = [...cmd.matchAll(/https?:\/\/([^/\s"']+)/gi)].map((m) => m[1].toLowerCase());
  const unknown =
    hosts.length === 0 ||
    hosts.some((h) => !s.allowed_domains.some((d) => h === d || h.endsWith("." + d)));
  if (!unknown) return null;
  return {
    decision: "block",
    rule: "secrets.exfiltration",
    reason: `Secret data sent to ${hosts.join(", ") || "an unknown destination"}`,
    risk: "high",
  };
}
