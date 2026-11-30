/**
 * SQL rules.
 *
 * Statements are parsed into an AST with node-sql-parser so that formatting
 * tricks (case, whitespace, multiple statements) cannot hide a destructive
 * command. If the parser cannot read a statement (it does not support every
 * Postgres feature, e.g. `DROP DATABASE`), we fall back to a conservative
 * keyword check rather than allowing it.
 */
import pkg from "node-sql-parser";
import type { Decision, Policy } from "../types.js";

const { Parser } = pkg;
const parser = new Parser();

/** Minimal view of a parsed statement. Only the fields we inspect. */
interface Statement {
  type?: string;
  keyword?: string;
  where?: unknown;
}

const block = (rule: string, reason: string): Decision => ({
  decision: "block",
  rule,
  reason,
  risk: "high",
});

function parse(sql: string): Statement[] | null {
  try {
    const ast = parser.astify(sql, { database: "PostgreSQL" });
    return (Array.isArray(ast) ? ast : [ast]) as unknown as Statement[];
  } catch {
    return null;
  }
}

/** Fallback when the parser fails. Errs on the side of blocking. */
function checkUnparsed(sql: string, r: Policy["rules"]["sql"]): Decision | null {
  if (r.block_drop && /\bdrop\s+(table|database|schema)\b/i.test(sql))
    return block("sql.no-drop", "DROP is not allowed");
  if (r.block_truncate && /\btruncate\b/i.test(sql))
    return block("sql.no-truncate", "TRUNCATE is not allowed");
  return null;
}

/** Block destructive SQL according to `rules.sql`. Returns null when nothing matches. */
export function checkSql(sql: string, policy: Policy): Decision | null {
  const r = policy.rules.sql;
  const statements = parse(sql);
  if (!statements) return checkUnparsed(sql, r);

  for (const s of statements) {
    const type = (s.type ?? "").toLowerCase();
    if (r.block_drop && type === "drop")
      return block("sql.no-drop", `DROP ${s.keyword ?? ""} is not allowed`.trim());
    if (r.block_truncate && type === "truncate")
      return block("sql.no-truncate", "TRUNCATE is not allowed");
    if (r.block_delete_without_where && type === "delete" && !s.where)
      return block("sql.no-delete-without-where", "DELETE without WHERE would remove every row");
    if (r.block_update_without_where && type === "update" && !s.where)
      return block("sql.no-update-without-where", "UPDATE without WHERE would change every row");
  }
  return null;
}

/** True if the statement changes data or schema. Used for production approval. */
export function isWriteSql(sql: string): boolean {
  return /\b(insert|update|delete|alter|create|drop|truncate|grant|revoke)\b/i.test(sql);
}
