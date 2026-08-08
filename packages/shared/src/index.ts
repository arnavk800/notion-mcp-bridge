/**
 * @mcp/shared — public API barrel export.
 *
 * Import anything from this package via:
 *   import { McpError, UpstreamError, logger, loadCredentials } from "@mcp/shared";
 */

// Types
export type {
  TextContent,
  ToolResult,
  RequiredCredentials,
  OptionalCredentials,
} from "./types.js";

// Errors
export { McpError, CredentialError, UpstreamError, ValidationError } from "./errors.js";

// Logger
export type { Logger } from "./logger.js";
export { createLogger, logger } from "./logger.js";

// Auth
export type { Credentials } from "./auth.js";
export { loadCredentials } from "./auth.js";
