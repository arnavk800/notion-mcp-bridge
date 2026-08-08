/**
 * Structured logger for MCP server packages.
 *
 * ⚠️  ALL output goes to `console.error` (stderr). Never use `console.log`
 * in an MCP server — stdout is the MCP protocol channel and any stray text
 * there will corrupt the JSON-RPC framing and crash the connection.
 *
 * Log lines are newline-delimited JSON (NDJSON) for easy ingestion into
 * log aggregators. Each line contains at minimum:
 *   { "level", "message", "timestamp", ...meta }
 *
 * Sensitive values can be redacted by name via the `redact` option on
 * `createLogger`.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

type LogLevel = "debug" | "info" | "warn" | "error";

interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  [key: string]: unknown;
}

interface LoggerOptions {
  /**
   * Minimum level to emit. Messages below this level are silently dropped.
   * Reads from the `LOG_LEVEL` environment variable if not provided.
   * Defaults to `"info"`.
   */
  minLevel?: LogLevel;

  /**
   * List of meta-object key names whose values should be masked with `"[REDACTED]"`.
   * Useful for keeping credentials and PII out of logs.
   *
   * @example `redact: ["apiKey", "password", "token"]`
   */
  redact?: string[];

  /**
   * Optional name tag added to every log line as `"logger"`.
   * Useful when multiple loggers are active in one process.
   */
  name?: string;
}

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
  /** Returns a child logger that inherits options but adds fixed `meta` fields. */
  child(bindings: Record<string, unknown>): Logger;
}

// ─── Level ordering ───────────────────────────────────────────────────────────

const LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function resolveMinLevel(raw: string | undefined): LogLevel {
  if (raw && raw in LEVELS) return raw as LogLevel;
  return "info";
}

// ─── Redaction ────────────────────────────────────────────────────────────────

function redactMeta(
  meta: Record<string, unknown>,
  keys: Set<string>
): Record<string, unknown> {
  if (keys.size === 0) return meta;
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    result[k] = keys.has(k) ? "[REDACTED]" : v;
  }
  return result;
}

// ─── Factory ──────────────────────────────────────────────────────────────────

/**
 * Create a structured stderr logger.
 *
 * @example
 * ```ts
 * import { createLogger } from "@mcp/shared";
 *
 * const logger = createLogger({ name: "my-server", redact: ["apiKey"] });
 * logger.info("Server started", { port: 3000 });
 * // → {"level":"info","message":"Server started","timestamp":"…","logger":"my-server","port":3000}
 * ```
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const minLevel = resolveMinLevel(
    options.minLevel ?? process.env["LOG_LEVEL"]
  );
  const redactKeys = new Set(options.redact ?? []);
  const staticBindings: Record<string, unknown> = options.name
    ? { logger: options.name }
    : {};

  function write(
    level: LogLevel,
    message: string,
    meta: Record<string, unknown> = {},
    extraBindings: Record<string, unknown> = {}
  ): void {
    if (LEVELS[level] < LEVELS[minLevel]) return;

    const entry: LogEntry = {
      level,
      message,
      timestamp: new Date().toISOString(),
      ...staticBindings,
      ...extraBindings,
      ...redactMeta(meta, redactKeys),
    };

    // ⚠️  console.error → stderr only. Never console.log.
    console.error(JSON.stringify(entry));
  }

  function makeLogger(extraBindings: Record<string, unknown> = {}): Logger {
    return {
      debug: (msg, meta) => write("debug", msg, meta, extraBindings),
      info: (msg, meta) => write("info", msg, meta, extraBindings),
      warn: (msg, meta) => write("warn", msg, meta, extraBindings),
      error: (msg, meta) => write("error", msg, meta, extraBindings),
      child: (bindings) =>
        makeLogger({ ...extraBindings, ...bindings }),
    };
  }

  return makeLogger();
}

/**
 * Default module-level logger.
 *
 * Most server packages should call `createLogger({ name: "my-server" })`
 * instead so log lines are tagged. This default is provided for convenience
 * during early development.
 */
export const logger: Logger = createLogger();
