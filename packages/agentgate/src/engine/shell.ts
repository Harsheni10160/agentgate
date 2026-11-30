/**
 * Shell rules.
 *
 * Commands are tokenised with shell-quote and split on operators (`&&`, `;`, `|`),
 * so a dangerous command cannot hide behind a harmless one. A leading `sudo`
 * is stripped. Flag patterns like `-rf` also match `-fr` and `-r -f`.
 */
import { parse } from "shell-quote";
import type { Decision, Policy } from "../types.js";

/** Split a command line into simple commands (handles && ; | and sudo). */
export function splitCommands(cmd: string): string[][] {
  const tokens = parse(cmd);
  const out: string[][] = [[]];
  for (const t of tokens) {
    if (typeof t === "object" && t !== null && "op" in t) out.push([]);
    else if (typeof t === "string") out[out.length - 1].push(t);
  }
  return out.map((c) => (c[0] === "sudo" ? c.slice(1) : c)).filter((c) => c.length > 0);
}

function matches(words: string[], pattern: string): boolean {
  const p = pattern.split(/\s+/);
  if (words[0] !== p[0]) return false;
  // Every pattern token must appear; flags like -rf also match -fr / -r -f.
  return p.slice(1).every((tok) => {
    if (/^-[a-z]+$/i.test(tok)) {
      const flags = new Set(
        words.filter((w) => /^-[a-z]+$/i.test(w)).flatMap((w) => w.slice(1).split("")),
      );
      return tok
        .slice(1)
        .split("")
        .every((f) => flags.has(f));
    }
    if (tok === "--force") return words.includes("--force") || words.includes("-f");
    return words.includes(tok);
  });
}

/** ENG-3: block dangerous shell commands. */
export function checkShell(cmd: string, policy: Policy): Decision | null {
  for (const words of splitCommands(cmd)) {
    for (const pattern of policy.rules.shell.block) {
      if (matches(words, pattern))
        return {
          decision: "block",
          rule: `shell.${pattern.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`,
          reason: `"${pattern}" is blocked`,
          risk: "high",
        };
    }
  }
  return null;
}
