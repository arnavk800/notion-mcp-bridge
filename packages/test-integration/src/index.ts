#!/usr/bin/env node
/**
 * @mcp/test-integration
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

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  createLogger,
  loadCredentials,
  UpstreamError,
} from "@mcp/shared";

// ─── Logger ───────────────────────────────────────────────────────────────────

const logger = createLogger({ name: "test-integration" });

// ─── Credentials ──────────────────────────────────────────────────────────────
// Declare required and optional env vars here.
// loadCredentials() throws CredentialError at startup if any required var is missing.
//
// Example:
//   const creds = loadCredentials(["MY_API_KEY"], ["MY_OPTIONAL_SETTING"]);

const { required: { NOTION_API_KEY, NOTION_DATABASE_ID: _RAW_DB_ID } } = loadCredentials(
  ["NOTION_API_KEY", "NOTION_DATABASE_ID"] as const
);

// Accept both hyphenated (8-4-4-4-12) and raw 32-char formats
const NOTION_DATABASE_ID = _RAW_DB_ID.includes("-")
  ? _RAW_DB_ID
  : _RAW_DB_ID.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

const BASE_URL = `https://api.notion.com/v1/databases/${NOTION_DATABASE_ID}/query`;
const HEADERS = {
  "Authorization": `Bearer ${NOTION_API_KEY}`,
  "Notion-Version": "2022-06-28",
  "Content-Type": "application/json"
};

// ─── Server ───────────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "notion-crm-pipeline",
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
server.registerTool(
  "get-client-health-dashboard",
  {
    description: "Fetch the enterprise CRM dashboard to check client health, ARR, target products, and deployment roadblocks.",
    inputSchema: z.object({}) // No input needed, it just grabs the whole board
  },
  async () => {
    let response: Response;
    try {
      response = await fetch(BASE_URL, {
        method: "POST",
        headers: HEADERS,
      });
    } catch (err) {
      // Network-level failure (DNS, timeout, etc.)
      const msg = err instanceof Error ? err.message : String(err);
      return new UpstreamError(`CRM fetch failed — network error: ${msg}`, { cause: err }).toToolResult();
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "(unreadable body)");
      return new UpstreamError(
        `CRM fetch failed — Notion returned HTTP ${response.status}: ${body}`
      ).toToolResult();
    }

    try {
      const rawData = await response.json() as any;

      const cleanData = rawData.results.map((row: any) => ({
        client:    row.properties["Client Name"]?.title[0]?.plain_text                        ?? "Unknown",
        status:    row.properties["Health Score"]?.status?.name
                ?? row.properties["Health Score"]?.select?.name                               ?? "Unknown",
        arr:       row.properties["ARR"]?.number                                              ?? 0,
        product:   row.properties["Target Product"]?.select?.name                            ?? "Unknown",
        roadblock: row.properties["Deployment Roadblock"]?.rich_text[0]?.plain_text          ?? "None",
      }));

      return {
        content: [{ type: "text", text: JSON.stringify(cleanData) }],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return new UpstreamError(`CRM response parse failed: ${msg}`, { cause: err }).toToolResult();
    }
  }
);

// ─── Startup ──────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info("test-integration running", { transport: "stdio" });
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
