/**
 * Shared TypeScript interfaces used across all MCP server packages.
 *
 * These mirror the shapes expected by the MCP SDK so every tool handler
 * returns a consistent, well-typed result without importing the SDK directly.
 */

/** A single content block returned inside a tool result. */
export interface TextContent {
  type: "text";
  text: string;
}

/**
 * The return type every MCP tool handler must produce.
 *
 * - On success: `{ content: [...] }`
 * - On recoverable error: `{ content: [...], isError: true }`
 *
 * Handlers must never throw — return `isError: true` instead so the LLM
 * can read the error message and self-correct.
 *
 * The index signature `[key: string]: unknown` is required for structural
 * compatibility with the MCP SDK's `CallToolResult` type, which includes it.
 */
export interface ToolResult {
  content: TextContent[];
  isError?: boolean;
  [key: string]: unknown;
}

/** Credential map returned by `loadCredentials` for required keys. */
export type RequiredCredentials<K extends string> = Record<K, string>;

/** Credential map returned by `loadCredentials` for optional keys. */
export type OptionalCredentials<K extends string> = Record<K, string | undefined>;
