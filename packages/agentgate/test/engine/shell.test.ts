import { describe, it, expect } from "vitest";
import { action, run } from "../helpers.js";

describe("Shell rules", () => {
  it.each([
    "rm -rf /",
    "rm -fr ./data",
    "rm -r -f ./data",
    "sudo rm -rf /var",
    "ls && git push --force origin main",
    "git push -f",
    "terraform destroy",
    `psql -c "DROP TABLE users"`,
  ])("blocks %s", (cmd) => expect(run(action("shell", cmd)).decision).toBe("block"));

  it.each(["ls -la", "git push origin main", "rm file.txt", "npm test"])("allows %s", (cmd) =>
    expect(run(action("shell", cmd)).decision).toBe("allow"),
  );

  it("produces a readable rule id", () =>
    expect(run(action("shell", "rm -rf /")).rule).toBe("shell.rm-rf"));
});
