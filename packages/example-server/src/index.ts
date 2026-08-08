#!/usr/bin/env node
/**
 * @mcp/example-server
 *
 * Minimal runnable MCP stdio server. This file is the canonical starting point
 * for every new integration in this monorepo.
 *
 * To create a new server, run:
 *   bash scripts/new-server.sh <your-server-name>
 *
 * That script copies this package, renames it, and leaves you ready to add tools.
 *
 * ─── Adding a tool ────────────────────────────────────────────────────────────
 *
 * server.registerTool(
 *   "tool-name",
 *   {
 *     description: "What this tool does",
 *     inputSchema: z.object({
 *       param: z.string().describe("What this param is"),
 *     }),
 *   },
 *   async ({ param }) => {
 *     try {
 *       const result = await doSomething(param);
 *       return { content: [{ type: "text", text: JSON.stringify(result) }] };
 *     } catch (err) {
 *       return new UpstreamError("Call failed", { cause: err }).toToolResult();
 *     }
 *   }
 * );
 *
 * ─── Rules ────────────────────────────────────────────────────────────────────
 *  1. Never use console.log — stdout is the MCP protocol channel.
 *     All logging goes through the `logger` from @mcp/shared (stderr only).
 *  2. Tool handlers must never throw. Catch errors and return isError: true.
 *  3. Credentials must come from process.env via loadCredentials().
 */

import process from "node:process";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  createLogger,
  loadCredentials,
  UpstreamError,
} from "@mcp/shared";

// ─── Logger ───────────────────────────────────────────────────────────────────

const logger = createLogger({ name: "example-server" });

// ─── Credentials ──────────────────────────────────────────────────────────────
// Declare required and optional env vars here.
// loadCredentials() throws CredentialError at startup if any required var is missing.
//
// Example:
//   const creds = loadCredentials(["MY_API_KEY"], ["MY_OPTIONAL_SETTING"]);

loadCredentials([], []); // No credentials required for the skeleton.

// ─── Server ───────────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "example-server",
  version: "0.1.0",
});

// ─── Tools ────────────────────────────────────────────────────────────────────
// ADD TOOLS HERE
//
// Each tool should follow this pattern:
//
//   server.registerTool("tool-name", { description, inputSchema }, async (args) => {
//     try {
//       ...
//       return { content: [{ type: "text", text: "..." }] };
//     } catch (err) {
//       return new UpstreamError("...", { cause: err }).toToolResult();
//     }
//   });

// ─── Startup ──────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info("example-server running", { transport: "stdio" });
}

// Top-level fatal error handler.
// Any error that escapes main() is unrecoverable — log it and exit non-zero
// so the MCP host process knows the server failed to start.
main().catch((error: unknown) => {
  logger.error("Fatal error — server failed to start", {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  process.exit(1);
});

// Re-export for use in type-checking integrations that import the skeleton.
export { z, UpstreamError };
