#!/usr/bin/env node
/**
 * github-issues.mjs
 *
 * Fetches the 3 most recently updated open issues from a GitHub repository
 * and prints a Markdown table showing Issue Title and Author.
 *
 * Usage:
 *   node scripts/github-issues.mjs
 *
 * No auth token required for public repos. If you hit rate limits (60 req/hr),
 * set GITHUB_TOKEN in your environment to raise the limit to 5,000 req/hr:
 *   GITHUB_TOKEN=ghp_... node scripts/github-issues.mjs
 */

const REPO     = "arnavk400/algo-risk-models";
const COUNT    = 3;
const FETCH    = 25; // fetch more so we have enough real issues after filtering out PRs
const URL      = `https://api.github.com/repos/${REPO}/issues?state=open&sort=updated&direction=desc&per_page=${FETCH}`;

const headers = {
  "Accept": "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "mcp-servers-script",
};

if (process.env.GITHUB_TOKEN) {
  headers["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
}

// ─── Fetch ────────────────────────────────────────────────────────────────────

const response = await fetch(URL, { headers });

if (!response.ok) {
  const err = await response.json().catch(() => ({}));
  console.error(`\n❌  GitHub API error ${response.status}: ${err.message ?? response.statusText}`);
  if (response.status === 403 || response.status === 429) {
    console.error(`    Rate limit hit. Set GITHUB_TOKEN in your env to increase the limit:\n`);
    console.error(`      GITHUB_TOKEN=ghp_... node scripts/github-issues.mjs\n`);
  }
  process.exit(1);
}

const issues = await response.json();

// GitHub issues endpoint also returns pull requests — filter those out
const openIssues = issues
  .filter((i) => !Object.prototype.hasOwnProperty.call(i, "pull_request"))
  .slice(0, COUNT);

if (openIssues.length === 0) {
  console.log(`\nNo open issues found for **${REPO}**.\n`);
  process.exit(0);
}

// ─── Render Markdown table ────────────────────────────────────────────────────

const now = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
const pad = (s, n) => String(s).padEnd(n);

// Calculate column widths dynamically so the table stays readable in a terminal
const titleWidth    = Math.max(13, ...openIssues.map((i) => i.title.length));
const authorWidth   = Math.max(8,  ...openIssues.map((i) => i.user.login.length + 1)); // +1 for @

const lines = [
  ``,
  `## ${REPO} — ${COUNT} Most Recently Updated Open Issues`,
  ``,
  `_Fetched: ${now}_`,
  ``,
  `| # | ${pad("Issue Title", titleWidth)} | ${pad("Author", authorWidth)} | Updated |`,
  `|---|${"-".repeat(titleWidth + 2)}|${"-".repeat(authorWidth + 2)}|---------|`,
];

openIssues.forEach((issue, i) => {
  const title   = `[${issue.title}](${issue.html_url})`;
  const author  = `[@${issue.user.login}](${issue.user.html_url})`;
  const updated = issue.updated_at.slice(0, 10); // YYYY-MM-DD
  lines.push(`| ${i + 1} | ${pad(title, titleWidth + issue.html_url.length + issue.title.length - issue.title.length + 4)} | ${pad(author, authorWidth + issue.user.html_url.length + issue.user.login.length + 5)} | ${updated} |`);
});

// Plain-text fallback (cleaner in terminals that don't render Markdown links)
lines.push(``);
lines.push(`---`);
lines.push(``);
lines.push(`### Plain text (terminal-friendly)`);
lines.push(``);
lines.push(`| # | ${"Issue Title".padEnd(titleWidth)} | ${"Author".padEnd(authorWidth)} | Updated    |`);
lines.push(`|---|${"-".repeat(titleWidth + 2)}|${"-".repeat(authorWidth + 2)}|------------|`);

openIssues.forEach((issue, i) => {
  const num     = String(i + 1);
  const title   = issue.title.length > titleWidth
    ? issue.title.slice(0, titleWidth - 1) + "…"
    : issue.title;
  const author  = `@${issue.user.login}`;
  const updated = issue.updated_at.slice(0, 10);
  lines.push(`| ${num} | ${title.padEnd(titleWidth)} | ${author.padEnd(authorWidth)} | ${updated} |`);
});

lines.push(``);

console.log(lines.join("\n"));
