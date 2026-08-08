/**
 * Error classes for MCP server packages.
 *
 * Design rules:
 *  1. All MCP-aware errors extend `McpError`.
 *  2. `McpError.toToolResult()` produces the `{ content, isError: true }` shape
 *     the MCP SDK expects — use this inside every tool handler's catch block.
 *  3. Fatal startup errors (missing credentials, bad config) should be thrown
 *     normally; they bubble up to the top-level handler which calls process.exit(1).
 */

import type { ToolResult } from "./types.js";

// ─── Base ────────────────────────────────────────────────────────────────────

/**
 * Base class for all MCP server errors.
 *
 * @example
 * ```ts
 * try {
 *   await callApi();
 * } catch (err) {
 *   return new UpstreamError("API call failed", { cause: err }).toToolResult();
 * }
 * ```
 */
export class McpError extends Error {
  /** Machine-readable error code forwarded to the LLM in the tool result. */
  readonly code: string;

  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, options);
    this.name = this.constructor.name;
    this.code = code;

    // Maintains correct prototype chain in transpiled ES5 output.
    Object.setPrototypeOf(this, new.target.prototype);
  }

  /**
   * Convert this error into a MCP-compatible tool result.
   *
   * The LLM receives the error message as readable text and the `isError`
   * flag signals it should retry or surface the failure to the user.
   */
  toToolResult(): ToolResult {
    return {
      content: [
        {
          type: "text",
          text: `[${this.code}] ${this.message}`,
        },
      ],
      isError: true,
    };
  }
}

// ─── Subclasses ───────────────────────────────────────────────────────────────

/**
 * Thrown when a required environment-variable credential is missing or empty.
 *
 * This is a **fatal** startup error — the server must not connect without its
 * credentials in place. Throw this from `loadCredentials`; let the top-level
 * handler catch it and call `process.exit(1)`.
 */
export class CredentialError extends McpError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "CREDENTIAL_ERROR", options);
  }
}

/**
 * Returned (not thrown) when an upstream API call fails in a recoverable way.
 *
 * Use `new UpstreamError(...).toToolResult()` inside tool handler catch blocks
 * so the LLM sees a structured error it can act on.
 */
export class UpstreamError extends McpError {
  /** HTTP status code from the upstream service, if available. */
  readonly statusCode?: number;

  constructor(
    message: string,
    options?: ErrorOptions & { statusCode?: number }
  ) {
    super(message, "UPSTREAM_ERROR", options);
    this.statusCode = options?.statusCode;
  }

  override toToolResult(): ToolResult {
    const statusPart =
      this.statusCode !== undefined ? ` (HTTP ${this.statusCode})` : "";
    return {
      content: [
        {
          type: "text",
          text: `[${this.code}]${statusPart} ${this.message}`,
        },
      ],
      isError: true,
    };
  }
}

/**
 * Returned (not thrown) when user-supplied tool input is invalid.
 *
 * Use this when Zod or manual validation rejects arguments before the API
 * call is even made, so the LLM knows to fix its input and retry.
 */
export class ValidationError extends McpError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "VALIDATION_ERROR", options);
  }
}
