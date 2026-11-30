/**
 * Policy loading and validation.
 *
 * `agentgate.yaml` is validated strictly: a typo must raise an error, never
 * silently turn a rule off.
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { Policy } from "./types.js";

export class PolicyError extends Error {
  constructor(message: string) {
    super(`agentgate.yaml: ${message}`);
    this.name = "PolicyError";
  }
}

export function templatePath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "..", "templates", "agentgate.yaml");
}

const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isStrArr = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

/** Validate shape so a typo can never silently disable a rule (ENG-6). */
export function validatePolicy(raw: unknown): Policy {
  const p = raw as Policy;
  if (!p || typeof p !== "object") throw new PolicyError("file is empty or not an object");
  if (p.version !== 1)
    throw new PolicyError(`unsupported version ${String(p.version)} (expected 1)`);
  if (typeof p.project !== "string") throw new PolicyError("project must be a string");
  if (!isStrArr(p.production_targets))
    throw new PolicyError("production_targets must be a list of strings");
  if (typeof p.approval?.timeout_seconds !== "number" || p.approval.timeout_seconds <= 0)
    throw new PolicyError("approval.timeout_seconds must be a positive number");
  const sql = p.rules?.sql;
  for (const k of [
    "block_drop",
    "block_truncate",
    "block_delete_without_where",
    "block_update_without_where",
  ] as const)
    if (!isBool(sql?.[k])) throw new PolicyError(`rules.sql.${k} must be true or false`);
  if (!isStrArr(p.rules.shell?.block))
    throw new PolicyError("rules.shell.block must be a list of strings");
  if (!isStrArr(p.rules.secrets?.sensitive_files))
    throw new PolicyError("rules.secrets.sensitive_files must be a list");
  if (!isStrArr(p.rules.secrets?.allowed_domains))
    throw new PolicyError("rules.secrets.allowed_domains must be a list");
  const max = p.rules.budget?.max_repeats;
  if (!Number.isInteger(max) || max < 1)
    throw new PolicyError("rules.budget.max_repeats must be a positive integer");
  return p;
}

/** Load agentgate.yaml from cwd, falling back to the default template. */
export function loadPolicy(cwd = process.cwd()): Policy {
  const local = join(cwd, "agentgate.yaml");
  const file = existsSync(local) ? local : templatePath();
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new PolicyError(`invalid YAML: ${(e as Error).message}`);
  }
  return validatePolicy(raw);
}
