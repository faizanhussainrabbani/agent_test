/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-04-15
 * @updated   2026-09-21
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * Strongly-typed runtime configuration for the framework.
 * Resolved by `loadConfig()` and memoised PER ENVIRONMENT, using this precedence:
 *   1. OS / CLI env vars
 *   2. .env (consumer's responsibility to load with dotenv)
 *   3. config/env/<ENV>.json
 *   4. defaults below
 *
 * This is Layer 3 of the configuration model (analysis §8.1): the application-under-test's own
 * settings. Layer 1 is `config/orchestrator.json` (global, non-secret) and Layer 2 is
 * `config/tenants/<tenant>.json` (per-tenant, non-secret). No layer ever holds a secret VALUE —
 * they hold env-var names, resolved by `src/support/tenant-context.ts` alone.
 */
export interface AppConfig {
  // 'uat' added alongside onboarding.py's TARGET_ENVIRONMENTS (checklist 6.16) — every value that
  // can end up in a generated config/env/<env>.json's "env" field belongs here.
  env: 'dev' | 'qa' | 'staging' | 'uat' | 'demo';
  app: {
    name: string;
    baseUrl: string;
    loginPath: string;
    /**
     * Accept a TLS certificate this platform does not trust, for THIS target only (IR-015).
     *
     * Absent or false everywhere unless somebody turned it on deliberately. It switches off
     * certificate verification for the whole browser context, so a genuinely self-signed internal
     * application and an intercepted connection become indistinguishable — which is exactly why it
     * is per-project and recorded, rather than a global convenience.
     */
    allowInsecureTls?: boolean;
  };
  api: { baseUrl: string; timeoutMs: number };
  timeouts: { actionMs: number; navigationMs: number; expectMs: number };
  features: { traceOnRetry: boolean; videoOnRetry: boolean };
}

const DEFAULT_ENV = 'qa';

/**
 * Resolved configs, keyed by what actually determines them.
 *
 * This was a single `cached: AppConfig | null` — one frozen slot per PROCESS. That is correct only
 * while a process serves exactly one environment: the second `loadConfig()` for a different tenant
 * silently returned the first tenant's config, pointing its pages at the wrong application. It made
 * in-process multi-tenant execution impossible by construction, which is the blocker recorded as
 * Gap 7 in the multi-tenant gap analysis.
 *
 * The key includes the ambient overrides, not just the env name: `BASE_URL` participates in the
 * result, so two loads that differ only by it are genuinely different configs and must not share a
 * cache entry. `ALLOW_INSECURE_TLS` is in the key for the same reason and one more — a stale hit
 * there would carry a decision about certificate verification into a load that did not ask for it.
 */
const cache = new Map<string, AppConfig>();

/**
 * Key separator. NUL cannot occur inside an environment variable's value, so no two distinct
 * (env, BASE_URL, API_BASE_URL) triples can collide into the same key — which a printable
 * separator like `|` cannot promise. Written as an ESCAPE: a raw control character in a source
 * file is exactly what `scripts/validate-sources.cjs` rejects, and it is right to.
 */
const KEY_SEPARATOR = '\u0000';

/** Drop every memoised config. Test seam — same `_…ForTests` convention as `_resetPoolsForTests`. */
export function _resetConfigCacheForTests(): void {
  cache.clear();
}

/** `https://host/ede` -> `https://host/ede/`. Empty stays empty, so the caller can complain. */
function withTrailingSlash(value: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return trimmed;
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

/**
 * Resolve the framework config for an environment.
 *
 * @param requestedEnv Environment to load. Omit to use `process.env.ENV` — the ambient behaviour
 *   every existing caller relies on. Pass it explicitly to load a specific tenant's config without
 *   depending on process-global state, which is what lets one process hold several tenants at once
 *   (analysis §8.1: "ambient env vars cannot distinguish tenants; explicit context can").
 */
export function loadConfig(requestedEnv?: string): AppConfig {
  const envName = (requestedEnv ?? process.env.ENV ?? DEFAULT_ENV).toLowerCase();
  const cacheKey = [
    envName,
    process.env.BASE_URL ?? '',
    process.env.API_BASE_URL ?? '',
    // Participates in the result, so it participates in the key — same rule as the two above.
    // Leaving it out would let the first load in a process decide TLS verification for every later
    // one, which is the wrong direction for this particular setting to be sticky in.
    process.env.ALLOW_INSECURE_TLS ?? '',
  ].join(KEY_SEPARATOR);
  const hit = cache.get(cacheKey);
  if (hit) return hit;
  // Packaging split (ADR-0007 §5): config/env/ belongs to the CONSUMER repo. Prefer the invoking
  // repo's copy (cwd — npm/Playwright always run from the repo root); the __dirname-relative path
  // is the monorepo-internal fallback and disappears with the package build.
  const candidates = [
    path.resolve(process.cwd(), `config/env/${envName}.json`),
    path.resolve(__dirname, `../../config/env/${envName}.json`),
  ];
  const configPath = candidates.find((p) => fs.existsSync(p));

  if (!configPath) {
    throw new Error(
      `[config-loader] No config file for ENV="${envName}". Expected at ${candidates[0]}`,
    );
  }

  const fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as AppConfig;

  // env-variable overrides win over JSON
  const merged: AppConfig = {
    ...fileConfig,
    app: {
      ...fileConfig.app,
      // Normalised to end with `/`. Playwright's own `baseURL` resolves a relative goto the
      // same way `new URL` does, so a base of `https://host/ede` (no trailing slash) loses its
      // last segment on every relative navigation. Doing it once here means neither the page
      // objects nor a spec calling `page.goto('x')` has to remember.
      baseUrl: withTrailingSlash(process.env.BASE_URL ?? fileConfig.app.baseUrl),
      // Env override exists so a one-off local run against a dev box with a self-signed cert does
      // not need the project's stored setting changed. Only an explicit "1"/"true" enables it —
      // any other value, including an empty variable, leaves the file's answer alone, because a
      // half-set variable must never silently switch certificate checking off.
      allowInsecureTls: ['1', 'true'].includes((process.env.ALLOW_INSECURE_TLS ?? '').toLowerCase())
        ? true
        : (fileConfig.app.allowInsecureTls ?? false),
    },
    api: {
      ...fileConfig.api,
      baseUrl: process.env.API_BASE_URL ?? fileConfig.api.baseUrl,
    },
  };

  const frozen = Object.freeze(merged);
  cache.set(cacheKey, frozen);
  return frozen;
}
