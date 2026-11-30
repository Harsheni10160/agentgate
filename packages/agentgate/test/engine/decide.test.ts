import { describe, it, expect } from "vitest";
import { decide } from "../../src/engine/index.js";
import { action, policy, run } from "../helpers.js";

describe("Production approval", () => {
  it("asks for writes on a production target", () =>
    expect(run(action("sql", "ALTER TABLE users ADD COLUMN x int", "prod-db")).decision).toBe(
      "ask",
    ));
  it("allows reads on a production target", () =>
    expect(run(action("sql", "SELECT 1", "prod-db")).decision).toBe("allow"));
  it("block takes priority over ask", () =>
    expect(run(action("sql", "DROP TABLE users", "prod-db")).decision).toBe("block"));
});

describe("Loop breaker", () => {
  it("blocks after max_repeats identical actions", () => {
    const store = new Map<string, number>();
    const max = policy.rules.budget.max_repeats;
    for (let i = 0; i < max; i++)
      expect(decide(action("shell", "npm test"), policy, store).decision).toBe("allow");
    expect(decide(action("shell", "npm test"), policy, store).rule).toBe("budget.loop");
  });
});
