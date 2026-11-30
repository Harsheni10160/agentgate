import { describe, it, expect } from "vitest";
import { validatePolicy, PolicyError } from "../src/policy.js";
import { policy } from "./helpers.js";

const clone = () =>
  structuredClone(policy) as unknown as {
    rules: { sql: Record<string, unknown> };
    version: unknown;
  };

describe("Policy validation", () => {
  it("accepts the default template", () => expect(() => validatePolicy(clone())).not.toThrow());

  it("rejects a typo instead of silently disabling a rule", () => {
    const bad = clone();
    bad.rules.sql.block_drop = "yes";
    expect(() => validatePolicy(bad)).toThrow(PolicyError);
  });

  it("rejects unknown versions", () => {
    const bad = clone();
    bad.version = 2;
    expect(() => validatePolicy(bad)).toThrow(/version/);
  });
});
