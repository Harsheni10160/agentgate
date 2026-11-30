import { describe, it, expect } from "vitest";
import { evaluateHook, toAction, toHookOutput } from "../../src/cli/hook.js";

const bash = (command: string) =>
  JSON.stringify({ session_id: "s", tool_name: "Bash", tool_input: { command } });

describe("Claude Code hook", () => {
  it("maps Bash to a shell action", () =>
    expect(toAction({ tool_name: "Bash", tool_input: { command: "ls" } })?.tool).toBe("shell"));
  it("ignores tools it does not guard", () => expect(toAction({ tool_name: "Read" })).toBeNull());
  it("maps block to deny", () =>
    expect(
      toHookOutput({ decision: "block", rule: "r", reason: "x", risk: "high" }).hookSpecificOutput
        .permissionDecision,
    ).toBe("deny"));
  it("denies rm -rf end to end", () =>
    expect(evaluateHook(bash("rm -rf /")).decision?.decision).toBe("block"));
});

describe("Hook fails safe", () => {
  it("bad JSON asks a human", () =>
    expect(evaluateHook("{not json").decision?.decision).toBe("ask"));
  it("broken policy asks a human", () => {
    const r = evaluateHook(bash("ls"), () => {
      throw new Error("boom");
    });
    expect(r.decision?.rule).toBe("agentgate.error");
  });
  it("unguarded tool returns no decision", () =>
    expect(evaluateHook(JSON.stringify({ tool_name: "Read" })).decision).toBeNull());
});
