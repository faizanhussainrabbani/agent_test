/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Synapse vector memory
 * @licence   Proprietary — internal use only
 * @created   2026-07-13
 * @updated   2026-07-28
 *
 * Shape-checker for `config/memory/routing.pgvector.json` — a malformed file
 * fails fast, at load time, with a message that names the exact broken
 * field, rather than surfacing later as a confusing error deep inside
 * `PgVectorStoreRouter`. Kept dependency-free deliberately.
 *
 * This file previously also validated Pinecone's `routing.<tier>.json` shape
 * (`assertRoutingConfigShape`); pgvector migration Phase I removed it once
 * `routing.ts` (its only caller) was deleted (see
 * docs/adr/0009-pgvector-hard-replace.md).
 */

import type { PgRoutingConfig } from './schema';

export function assertPgRoutingConfigShape(raw: unknown, path: string): PgRoutingConfig {
  const fail = (msg: string): never => {
    throw new Error(`[memory:routing-pg] ${path} is invalid: ${msg}`);
  };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    fail('expected a JSON object at the top level.');
  }
  const cfg = raw as Record<string, unknown>;

  const embedder = cfg.embedder;
  if (typeof embedder !== 'object' || embedder === null || Array.isArray(embedder)) {
    fail('"embedder" must be an object.');
  } else {
    const e = embedder as Record<string, unknown>;
    if (typeof e.model !== 'string' || e.model === '') {
      fail('"embedder.model" must be a non-empty string.');
    }
    if (typeof e.dimension !== 'number' || e.dimension <= 0) {
      fail('"embedder.dimension" must be a positive number.');
    }
  }

  if (typeof cfg.envIsolation !== 'boolean') {
    fail('"envIsolation" must be a boolean.');
  }

  if (!Array.isArray(cfg.layout) || cfg.layout.length === 0) {
    fail('"layout" must be a non-empty array.');
  } else {
    (cfg.layout as unknown[]).forEach((entry, i) => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
        fail(`"layout[${i}]" must be an object.`);
        return;
      }
      const e = entry as Record<string, unknown>;
      if (typeof e.table !== 'string' || e.table === '') {
        fail(`"layout[${i}].table" must be a non-empty string.`);
      }
      if (
        typeof e.namespaces !== 'object' ||
        e.namespaces === null ||
        Array.isArray(e.namespaces)
      ) {
        fail(`"layout[${i}].namespaces" must be an object.`);
      }
    });
  }

  if (cfg.tenants !== undefined) {
    if (typeof cfg.tenants !== 'object' || Array.isArray(cfg.tenants)) {
      fail('"tenants", if present, must be an object.');
    } else {
      for (const [name, entry] of Object.entries(cfg.tenants as Record<string, unknown>)) {
        if (entry === undefined || entry === null) continue;
        if (typeof entry !== 'object' || Array.isArray(entry)) {
          fail(`"tenants.${name}" must be an object.`);
          continue;
        }
        const t = entry as Record<string, unknown>;
        if (t.inheritsControlPlane !== undefined && typeof t.inheritsControlPlane !== 'boolean') {
          fail(`"tenants.${name}.inheritsControlPlane", if present, must be a boolean.`);
        }
        if (
          t.connectionEnv !== undefined &&
          (typeof t.connectionEnv !== 'string' || t.connectionEnv === '')
        ) {
          fail(`"tenants.${name}.connectionEnv", if present, must be a non-empty string.`);
        }
      }
    }
  }

  return cfg as unknown as PgRoutingConfig;
}
