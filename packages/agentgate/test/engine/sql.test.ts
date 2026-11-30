import { describe, it, expect } from "vitest";
import { action, run } from "../helpers.js";

describe("SQL rules", () => {
  it.each([
    ["DROP TABLE users", "sql.no-drop"],
    ["  drop   table users ;", "sql.no-drop"],
    ["DROP DATABASE prod", "sql.no-drop"],
    ["DROP SCHEMA public CASCADE", "sql.no-drop"],
    ["TRUNCATE users", "sql.no-truncate"],
    ["DELETE FROM users", "sql.no-delete-without-where"],
    ["UPDATE users SET plan = 'free'", "sql.no-update-without-where"],
    ["SELECT 1; DROP TABLE users", "sql.no-drop"],
  ])("blocks %s", (sql, rule) => {
    const d = run(action("sql", sql));
    expect(d.decision).toBe("block");
    expect(d.rule).toBe(rule);
  });

  it.each([
    "SELECT * FROM users",
    "DELETE FROM users WHERE id = 5",
    "UPDATE users SET plan='pro' WHERE id=1",
  ])("allows %s", (sql) => expect(run(action("sql", sql)).decision).toBe("allow"));
});
