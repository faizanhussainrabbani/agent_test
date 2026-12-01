/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/logger.ts — always-on multi-tenant structured logger (analysis §8.2).
 *
 * Minimal structured JSON logger with the two multi-tenant additions §8.2 calls for:
 *   - `logger.for(tenant, slug)` child factory — stamps tenant + slug into every entry's meta so
 *     orchestrator aggregation can group by tenant (§6.6 G4 telemetry reads these fields).
 *   - Secret redaction — any resolved tenant secret value registered via `registerSecrets()` is
 *     masked in message and meta before emission (§8.4 architect rule 2: no secret values at
 *     rest, anywhere — logs included).
 *
 * Single-line, machine-parsable JSON entries ({ts, level, msg, ...meta}); LOG_LEVEL stays global
 * (host-level), never per tenant. Swap for pino/winston later without touching callers.
 */

type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
};

const DEFAULT_LEVEL: LogLevel = 'info';

// Resolve LOG_LEVEL defensively: an unset OR unrecognised value (e.g. 'verbose') must fall back
// to the default, NOT silence the logger. Without this, LEVEL_ORDER[CURRENT_LEVEL] would be
// undefined and `n >= undefined` is always false — suppressing every level, including warn/error,
// so a failing run produces no diagnostic output at all.
function resolveLevel(raw: string | undefined): LogLevel {
  const candidate = raw?.trim().toLowerCase();
  if (candidate && candidate in LEVEL_ORDER) return candidate as LogLevel;
  if (candidate) {
    console.error(
      `[logger] Unrecognised LOG_LEVEL "${raw}" — falling back to "${DEFAULT_LEVEL}". ` +
        `Valid values: ${Object.keys(LEVEL_ORDER).join(', ')}.`,
    );
  }
  return DEFAULT_LEVEL;
}

const CURRENT_LEVEL: LogLevel = resolveLevel(process.env.LOG_LEVEL);

function shouldLog(level: LogLevel): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[CURRENT_LEVEL];
}

// ── Secret redaction (§8.4 rule 2) ────────────────────────────────────────────
// tenant-context.ts registers every secret VALUE it resolves; emission masks them wherever they
// appear. Values, not names — a leaked TENANT_ACME_USER_PASSWORD string in a URL or error message
// is exactly the case this catches. Short values (<6 chars) are skipped: masking e.g. "qa" would
// shred ordinary log text without protecting anything real.
const SECRET_VALUES = new Set<string>();

export function registerSecrets(values: Iterable<string | undefined>): void {
  for (const value of values) {
    if (value && value.length >= 6) SECRET_VALUES.add(value);
  }
}

function redactString(text: string): string {
  let out = text;
  for (const secret of SECRET_VALUES) {
    while (out.includes(secret)) out = out.replace(secret, '«redacted»');
  }
  return out;
}

/**
 * Deep-redact any structure before it leaves the process — exported because a failure log written
 * straight to disk (tests/core/base.test.ts) bypasses `emit()` entirely and would otherwise persist
 * whatever a Playwright error message happened to contain, unmasked.
 */
export function redactDeep(value: unknown): unknown {
  return redact(value);
}

function redact(value: unknown): unknown {
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = redact(v);
    return out;
  }
  return value;
}

function emit(
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>,
  bound?: Record<string, unknown>,
): void {
  if (!shouldLog(level)) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: redactString(message),
    ...(bound ?? {}),
    ...(redact(meta ?? {}) as Record<string, unknown>),
  };
  // single line, machine-parsable
  console.log(JSON.stringify(entry));
}

export interface Logger {
  trace(message: string, meta?: Record<string, unknown>): void;
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
  /** Child logger stamping {tenant, slug} into every entry (orchestrator groups by tenant). */
  for(tenant: string, slug?: string): Logger;
}

function makeLogger(bound?: Record<string, unknown>): Logger {
  return {
    trace: (m, meta) => emit('trace', m, meta, bound),
    debug: (m, meta) => emit('debug', m, meta, bound),
    info: (m, meta) => emit('info', m, meta, bound),
    warn: (m, meta) => emit('warn', m, meta, bound),
    error: (m, meta) => emit('error', m, meta, bound),
    for: (tenant, slug) => makeLogger({ ...(bound ?? {}), tenant, ...(slug ? { slug } : {}) }),
  };
}

export const logger: Logger = makeLogger();
