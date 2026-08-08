#!/usr/bin/env node
/**
 * run-health-report.mjs
 *
 * Standalone script that replicates the get-client-health-dashboard tool logic,
 * filters for "At Risk" clients, and prints a Markdown triage report to stdout.
 *
 * Usage:
 *   node packages/test-integration/src/run-health-report.mjs
 *
 * Required env vars (loaded from your .env via --env-file, or pre-exported):
 *   NOTION_API_KEY
 *   NOTION_DATABASE_ID
 */

const { NOTION_API_KEY, NOTION_DATABASE_ID } = process.env;

if (!NOTION_API_KEY || !NOTION_DATABASE_ID) {
  console.error(
    "Error: NOTION_API_KEY and NOTION_DATABASE_ID must be set in your environment."
  );
  process.exit(1);
}

const BASE_URL = `https://api.notion.com/v1/databases/${NOTION_DATABASE_ID}/query`;
const HEADERS = {
  Authorization: `Bearer ${NOTION_API_KEY}`,
  "Notion-Version": "2022-06-28",
  "Content-Type": "application/json",
};

// ─── Fetch & clean ────────────────────────────────────────────────────────────

const response = await fetch(BASE_URL, { method: "POST", headers: HEADERS });

if (!response.ok) {
  console.error(`Error: Notion API returned ${response.status} ${response.statusText}`);
  process.exit(1);
}

const rawData = await response.json();

const allClients = rawData.results.map((row) => ({
  client:    row.properties["Client Name"]?.title[0]?.plain_text      ?? "Unknown",
  status:    row.properties["Health Score"]?.status?.name
          ?? row.properties["Health Score"]?.select?.name             ?? "Unknown",
  arr:       row.properties["ARR"]?.number                            ?? 0,
  product:   row.properties["Target Product"]?.select?.name           ?? "Unknown",
  roadblock: row.properties["Deployment Roadblock"]?.rich_text[0]?.plain_text ?? "None",
}));

const atRisk = allClients.filter(
  (c) => c.status.toLowerCase() === "at risk"
);

// ─── Format Markdown report ───────────────────────────────────────────────────

const now = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

if (atRisk.length === 0) {
  console.log(`# CSCE Triage Report — At Risk Clients\n\n_Generated: ${now}_\n\nNo clients currently flagged as **At Risk**.`);
  process.exit(0);
}

const formatArr = (n) =>
  n >= 1_000_000
    ? `$${(n / 1_000_000).toFixed(2)}M`
    : `$${n.toLocaleString("en-US")}`;

const lines = [
  `# CSCE Triage Report — At Risk Clients`,
  ``,
  `_Generated: ${now}_`,
  ``,
  `> **${atRisk.length} client${atRisk.length !== 1 ? "s" : ""} flagged At Risk** — review before your triage meeting.`,
  ``,
  `---`,
  ``,
];

atRisk.forEach((c, i) => {
  lines.push(
    `## ${i + 1}. ${c.client}`,
    ``,
    `| Field             | Value |`,
    `|-------------------|-------|`,
    `| **Health Status** | ⚠️ At Risk |`,
    `| **ARR**           | ${formatArr(c.arr)} |`,
    `| **Target Product**| ${c.product} |`,
    `| **Deployment Roadblock** | ${c.roadblock} |`,
    ``,
    `---`,
    ``
  );
});

console.log(lines.join("\n"));
