#!/usr/bin/env bash
# scripts/new-server.sh
#
# Scaffold a new MCP server package from the example-server template.
#
# Usage:
#   bash scripts/new-server.sh <server-name>
#
# Example:
#   bash scripts/new-server.sh jira
#   → creates packages/jira/ with name @mcp/jira, ready for tool implementation
#
# What this script does:
#   1. Validates the argument and that the target directory does not exist.
#   2. Copies packages/example-server to packages/<server-name>.
#   3. Renames all occurrences of "example-server" to the new name in key files.
#   4. Prints next steps.

set -euo pipefail

# ─── Resolve script / repo root ───────────────────────────────────────────────

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
PACKAGES_DIR="${REPO_ROOT}/packages"
TEMPLATE_DIR="${PACKAGES_DIR}/example-server"

# ─── Argument validation ──────────────────────────────────────────────────────

if [[ $# -ne 1 ]]; then
  echo "❌  Usage: bash scripts/new-server.sh <server-name>"
  echo ""
  echo "    <server-name> must be a lowercase, hyphen-separated identifier."
  echo "    Example: bash scripts/new-server.sh jira"
  exit 1
fi

SERVER_NAME="${1}"

# Validate name format: lowercase letters, digits, and hyphens only.
if [[ ! "${SERVER_NAME}" =~ ^[a-z][a-z0-9-]*$ ]]; then
  echo "❌  Invalid server name: '${SERVER_NAME}'"
  echo "    Names must start with a lowercase letter and contain only"
  echo "    lowercase letters, digits, and hyphens (e.g. 'my-tool', 'jira')."
  exit 1
fi

TARGET_DIR="${PACKAGES_DIR}/${SERVER_NAME}"

if [[ -d "${TARGET_DIR}" ]]; then
  echo "❌  Package directory already exists: packages/${SERVER_NAME}"
  echo "    Choose a different name or remove the existing directory first."
  exit 1
fi

if [[ ! -d "${TEMPLATE_DIR}" ]]; then
  echo "❌  Template directory not found: packages/example-server"
  echo "    Make sure you are running this script from the repo root or via pnpm."
  exit 1
fi

# ─── Copy template ────────────────────────────────────────────────────────────

echo "📋  Copying template → packages/${SERVER_NAME} ..."
cp -r "${TEMPLATE_DIR}" "${TARGET_DIR}"

# ─── Portable sed helper ──────────────────────────────────────────────────────
# macOS requires `sed -i ''`; GNU/Linux requires `sed -i`.

sedi() {
  if sed --version 2>/dev/null | grep -q "GNU"; then
    sed -i "$@"
  else
    sed -i '' "$@"
  fi
}

# ─── Rename occurrences in key files ─────────────────────────────────────────

echo "✏️   Updating package name and references ..."

# package.json  — name field (@mcp/example-server → @mcp/<server-name>)
#               — description field
#               — bin key
sedi \
  -e "s|@mcp/example-server|@mcp/${SERVER_NAME}|g" \
  -e "s|example-server|${SERVER_NAME}|g" \
  "${TARGET_DIR}/package.json"

# src/index.ts  — server name string literal and JSDoc reference
sedi \
  -e "s|example-server|${SERVER_NAME}|g" \
  "${TARGET_DIR}/src/index.ts"

# ─── Done ─────────────────────────────────────────────────────────────────────

echo ""
echo "✅  Created packages/${SERVER_NAME}/"
echo ""
echo "Next steps:"
echo "  1. Install dependencies:"
echo "       cd ${REPO_ROOT} && pnpm install"
echo ""
echo "  2. Open packages/${SERVER_NAME}/src/index.ts and:"
echo "       a. Add required credential env var names to loadCredentials()."
echo "       b. Register your tools in the '# ADD TOOLS HERE' section."
echo ""
echo "  3. Build and verify:"
echo "       pnpm --filter @mcp/${SERVER_NAME} build"
echo "       node packages/${SERVER_NAME}/build/index.js"
echo ""
echo "  4. Register the server in mcp.json with:"
echo "       command: node"
echo "       args: [\"<absolute-path>/packages/${SERVER_NAME}/build/index.js\"]"
