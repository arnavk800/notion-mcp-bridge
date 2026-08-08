/**
 * Environment-variable credential loader for MCP server packages.
 *
 * Rules enforced here:
 *  1. All credentials come from `process.env` — never hardcoded.
 *  2. Missing or empty **required** variables throw `CredentialError` immediately
 *     at startup, before the server connects to the MCP transport. Fail fast.
 *  3. Missing **optional** variables return `undefined` in the result map.
 *
 * @example
 * ```ts
 * import { loadCredentials } from "@mcp/shared";
 *
 * const creds = loadCredentials(
 *   ["JIRA_API_TOKEN", "JIRA_BASE_URL"],   // required
 *   ["JIRA_DEFAULT_PROJECT"]               // optional
 * );
 *
 * // creds.required.JIRA_API_TOKEN  → string (guaranteed non-empty)
 * // creds.optional.JIRA_DEFAULT_PROJECT → string | undefined
 * ```
 */

import { CredentialError } from "./errors.js";
import type { OptionalCredentials, RequiredCredentials } from "./types.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Credentials<
  R extends string,
  O extends string = never,
> {
  /** Required credentials — guaranteed to be non-empty strings. */
  required: RequiredCredentials<R>;
  /** Optional credentials — may be `undefined` if the env var is absent. */
  optional: OptionalCredentials<O>;
}

// ─── Implementation ───────────────────────────────────────────────────────────

/**
 * Load and validate environment-variable credentials at server startup.
 *
 * @param required - Env var names that MUST be present and non-empty.
 *                   Throws `CredentialError` if any are missing.
 * @param optional - Env var names that MAY be absent.
 *                   Returns `undefined` for any that are not set.
 *
 * @throws {CredentialError} If one or more required variables are missing or empty.
 */
export function loadCredentials<
  R extends string,
  O extends string = never,
>(
  required: R[],
  optional: O[] = [] as unknown as O[]
): Credentials<R, O> {
  // ── Validate required vars ──────────────────────────────────────────────────
  const missing: string[] = [];

  for (const key of required) {
    const value = process.env[key];
    if (value === undefined || value.trim() === "") {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    throw new CredentialError(
      `Missing required environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. ` +
        `Set ${missing.length > 1 ? "them" : "it"} before starting the server.`
    );
  }

  // ── Build result maps ───────────────────────────────────────────────────────
  const requiredResult = {} as RequiredCredentials<R>;
  for (const key of required) {
    // Safe cast: we verified above that all values are non-empty strings.
    requiredResult[key] = process.env[key] as string;
  }

  const optionalResult = {} as OptionalCredentials<O>;
  for (const key of optional) {
    const value = process.env[key];
    optionalResult[key] = value === "" ? undefined : value;
  }

  return { required: requiredResult, optional: optionalResult };
}
