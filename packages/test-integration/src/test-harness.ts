#!/usr/bin/env node
/**
 * test-harness.ts
 *
 * Headless validation harness for the `get-client-health-dashboard` MCP tool.
 * Spawns the MCP server as a child process over stdio, sends a well-formed
 * JSON-RPC `tools/call` request, receives the tool result, filters for
 * "At Risk" clients, and prints the final Markdown triage report to stdout.
 *
 * Intended to be run against the built server binary before every production
 * deployment to CSCE hosts so engineers can verify the exact data structure
 * their users will see.
 *
 * Usage (from anywhere — use the absolute path to .env):
 *   node --env-file=/absolute/path/to/.env packages/test-integration/build/test-harness.js
 *
 * Or via pnpm from the repo root (INIT_CWD resolves .env automatically):
 *   pnpm --filter @mcp/test-integration run harness
 *
 * Required env vars (loaded from .env via --env-file — never hardcoded here):
 *   NOTION_API_KEY        — Notion integration secret
 *   NOTION_DATABASE_ID    — ID of the CRM database (not a page)
 *
 * Security notes:
 *   - Credentials are read exclusively from process.env; no values are
 *     embedded in this file.
 *   - The child server process inherits only the env vars it explicitly
 *     requires; no extra secrets are leaked into its environment.
 *   - All logging goes to stderr so stdout carries only the clean report.
 *   - Network traffic goes to the Notion API over TLS (enforced by fetch).
 */

import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ClientRecord {
  client: string;
  status: string;
  arr: number;
  product: string;
  roadblock: string;
}

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: number;
  method: string;
  params: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id?: number;
  result?: {
    isError?: boolean;
    content?: Array<{ type: string; text: string }>;
  };
  error?: { code: number; message: string };
}

// ─── Credential guard ─────────────────────────────────────────────────────────
// Fail immediately if the required vars are absent so engineers get a clear
// message rather than a cryptic JSON-RPC error later.

const REQUIRED_VARS = ["NOTION_API_KEY", "NOTION_DATABASE_ID"] as const;
const missing = REQUIRED_VARS.filter(
  (v) => !process.env[v] || process.env[v]!.trim() === ""
);
if (missing.length > 0) {
  process.stderr.write(
    `[test-harness] ❌  Missing required env var(s): ${missing.join(", ")}\n` +
      `               Run with:  node --env-file=.env ...\n`
  );
  process.exit(1);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatArr(n: number): string {
  return n >= 1_000_000
    ? `$${(n / 1_000_000).toFixed(2)}M`
    : `$${n.toLocaleString("en-US")}`;
}

function buildMarkdownReport(atRisk: ClientRecord[], total: number): string {
  const now = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const lines: string[] = [
    `# CSCE Triage Report — At Risk Clients`,
    ``,
    `_Generated: ${now}_`,
    ``,
  ];

  if (atRisk.length === 0) {
    lines.push(
      `> ✅  No clients are currently flagged **At Risk** (${total} total reviewed).`
    );
  } else {
    lines.push(
      `> ⚠️  **${atRisk.length} client${atRisk.length !== 1 ? "s" : ""} flagged At Risk** out of ${total} total — review before your triage meeting.`,
      ``,
      `---`,
      ``
    );

    atRisk.forEach((c, i) => {
      lines.push(
        `## ${i + 1}. ${c.client}`,
        ``,
        `| Field                    | Value |`,
        `|--------------------------|-------|`,
        `| **Health Status**        | ⚠️ At Risk |`,
        `| **ARR**                  | ${formatArr(c.arr)} |`,
        `| **Target Product**       | ${c.product} |`,
        `| **Deployment Roadblock** | ${c.roadblock} |`,
        ``,
        `---`,
        ``
      );
    });
  }

  return lines.join("\n");
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  // Resolve the compiled server entry point relative to this file.
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const serverBin = path.resolve(__dirname, "index.js");

  process.stderr.write(`[test-harness] Spawning MCP server: ${serverBin}\n`);

  // Spawn the server, forwarding only the credentials it needs.
  // Using `env` explicitly limits what the child process can read.
  const child = spawn(process.execPath, [serverBin], {
    env: {
      NOTION_API_KEY: process.env["NOTION_API_KEY"],
      NOTION_DATABASE_ID: process.env["NOTION_DATABASE_ID"],
      PATH: process.env["PATH"],
    },
    stdio: ["pipe", "pipe", "inherit"], // stdin/stdout piped; stderr inherited
  });

  child.on("error", (err: Error) => {
    process.stderr.write(
      `[test-harness] ❌  Failed to spawn server process: ${err.message}\n`
    );
    process.exit(1);
  });

  const rl = createInterface({ input: child.stdout! });
  let initDone = false;
  let callDone = false;

  // JSON-RPC message ID counter
  let msgId = 0;

  function send(req: JsonRpcRequest): void {
    const line = JSON.stringify(req) + "\n";
    child.stdin!.write(line);
  }

  // ── MCP handshake ────────────────────────────────────────────────────────────
  // The MCP stdio transport is line-delimited JSON-RPC 2.0.
  // We must first send `initialize`, then `notifications/initialized`, then
  // our `tools/call` request.
  send({
    jsonrpc: "2.0",
    id: ++msgId,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-harness", version: "1.0.0" },
    },
  });

  rl.on("line", (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    let msg: JsonRpcResponse;
    try {
      msg = JSON.parse(trimmed) as JsonRpcResponse;
    } catch {
      // Non-JSON output from the server — log and ignore.
      process.stderr.write(
        `[test-harness] (non-JSON from server): ${trimmed}\n`
      );
      return;
    }

    // ── Handle initialize response ──────────────────────────────────────────
    if (!initDone && msg.id === 1) {
      if (msg.error) {
        process.stderr.write(
          `[test-harness] ❌  initialize failed: ${msg.error.message}\n`
        );
        child.kill();
        process.exit(1);
      }

      initDone = true;
      process.stderr.write(`[test-harness] ✅  MCP handshake complete\n`);

      // Send the required initialized notification (no id = notification)
      child.stdin!.write(
        JSON.stringify({
          jsonrpc: "2.0",
          method: "notifications/initialized",
          params: {},
        }) + "\n"
      );

      // Now call the tool
      send({
        jsonrpc: "2.0",
        id: ++msgId,
        method: "tools/call",
        params: {
          name: "get-client-health-dashboard",
          arguments: {},
        },
      });
      return;
    }

    // ── Handle tools/call response ──────────────────────────────────────────
    if (!callDone && msg.id === 2) {
      callDone = true;
      child.stdin!.end();

      if (msg.error) {
        process.stderr.write(
          `[test-harness] ❌  tools/call error: ${msg.error.message}\n`
        );
        child.kill();
        process.exit(1);
      }

      // Unwrap the MCP tool result structure
      const result = msg.result;

      if (result?.isError) {
        process.stderr.write(
          `[test-harness] ❌  Tool returned isError=true:\n${result.content?.[0]?.text ?? "(no message)"}\n`
        );
        child.kill();
        process.exit(1);
      }

      const rawText = result?.content?.[0]?.text;
      if (!rawText) {
        process.stderr.write(
          `[test-harness] ❌  Tool returned empty content\n`
        );
        child.kill();
        process.exit(1);
      }

      let allClients: ClientRecord[];
      try {
        allClients = JSON.parse(rawText) as ClientRecord[];
      } catch {
        process.stderr.write(
          `[test-harness] ❌  Tool response was not valid JSON:\n${rawText}\n`
        );
        child.kill();
        process.exit(1);
      }

      // Filter for "At Risk" — case-insensitive to match how operators enter it
      const atRisk = allClients.filter((c) =>
        c.status.toLowerCase().includes("at risk")
      );

      process.stderr.write(
        `[test-harness] Fetched ${allClients.length} client record(s); ` +
          `${atRisk.length} flagged At Risk.\n`
      );

      // Print the Markdown report to stdout for CSCE verification
      process.stdout.write(buildMarkdownReport(atRisk, allClients.length) + "\n");
      child.kill();
      process.exit(0);
    }
  });

  // Guard: if the server exits before we get a result, report the failure.
  child.on("close", (code: number | null) => {
    if (!callDone) {
      process.stderr.write(
        `[test-harness] ❌  Server exited (code ${code}) before tool call completed\n`
      );
      process.exit(1);
    }
  });
}

main().catch((err: unknown) => {
  process.stderr.write(
    `[test-harness] ❌  Unexpected error: ${err instanceof Error ? err.message : String(err)}\n`
  );
  process.exit(1);
});
