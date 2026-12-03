/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/capabilities/network-resilience.ts — optional `networkResilience` capability
 * (analysis §8.2), ported from a prior production framework's battle-tested helper.
 *
 * Absorbs transient throttling (429, 503, CDN "too much traffic" responses) at the network layer
 * so infrastructure noise never surfaces as random test failures. Systematic changes from the
 * original:
 *   - Thresholds come from the tenant's `capabilities.networkResilience` block, not global config.
 *   - The CloudFront-403 detector generalises to per-tenant `cdnRateLimits` matchers
 *     (status + server-header substring) — other tenants sit behind Akamai/Cloudflare.
 *   - `wire(page, ctx, cfg)` installs interceptor + page-reload on every page the framework
 *     opens — the planner's live-walk pages hit the same rate limits.
 *
 * Hard-won behaviour preserved verbatim:
 *   - Only xhr/fetch are guarded — route.fetch()+fulfill() breaks OAuth/SAML redirect chains on
 *     document navigations.
 *   - A bare 403 is NOT retried — only CDN-identified throttle 403s; genuine authorization
 *     failures must surface.
 *   - Teardown-error swallowing is surgical: only closed/disposed errors are swallowed.
 *   - Slow-endpoint carve-out: matched endpoints get a longer fetch timeout so the genuine
 *     gateway status surfaces instead of a misleading route.fetch timeout.
 *   - Full jitter prevents throttled concurrent retries from resynchronising.
 */

import type { APIResponse, Page } from '@playwright/test';

import { logger } from '../logger';
import type { TenantContext } from '../tenant-context';
import type { TenantCapability } from './types';

export interface CdnRateLimitMatcher {
  status: number;
  serverHeaderIncludes: string;
}

export interface NetworkResilienceConfig {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  retryStatuses?: number[];
  reloadOnRateLimit?: boolean;
  reloadWaitMs?: number;
  uploadPacingMs?: number;
  cdnRateLimits?: CdnRateLimitMatcher[];
  slowEndpointPattern?: string;
  slowEndpointFetchTimeoutMs?: number;
}

const DEFAULTS = {
  maxRetries: 4,
  baseDelayMs: 2_000,
  maxDelayMs: 30_000,
  retryStatuses: [429, 503],
  reloadOnRateLimit: true,
  reloadWaitMs: 10_000,
  uploadPacingMs: 0,
  cdnRateLimits: [{ status: 403, serverHeaderIncludes: 'cloudfront' }] as CdnRateLimitMatcher[],
  slowEndpointPattern: '/download(?:[/?]|$)',
  slowEndpointFetchTimeoutMs: 60_000,
};

type Resolved = Required<NetworkResilienceConfig>;

function withDefaults(cfg: NetworkResilienceConfig): Resolved {
  return { ...DEFAULTS, ...cfg } as Resolved;
}

const GUARDED_RESOURCE_TYPES: ReadonlySet<string> = new Set(['xhr', 'fetch']);
const RATE_LIMITED_STATUS = 429;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Full jitter spreads concurrent retries so a throttled burst does not resynchronise
// and immediately re-trip the limit on the next attempt.
function jitter(maxMs: number): number {
  return Math.round(Math.random() * maxMs);
}

// Honour an explicit Retry-After (delta-seconds or HTTP-date) when the server sends one.
function retryAfterMs(response: APIResponse): number | null {
  const header = response.headers()['retry-after'];
  if (!header) return null;

  const seconds = Number.parseInt(header, 10);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);

  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) return Math.max(0, dateMs - Date.now());

  return null;
}

// A bare 403 is usually a genuine authorization failure and must NOT be retried — only retry a
// CDN-identified throttle response, matched by status + server header per the tenant's config.
function isCdnRateLimit(response: APIResponse, matchers: CdnRateLimitMatcher[]): boolean {
  const server = (response.headers()['server'] ?? '').toLowerCase();
  return matchers.some(
    (m) => response.status() === m.status && server.includes(m.serverHeaderIncludes.toLowerCase()),
  );
}

// A route handler can still be in flight when Playwright tears the context down at test end.
// Fetching/continuing/fulfilling against a disposed response or closed context then throws —
// harmless, because the page is going away and the request is moot. Detect ONLY these teardown
// errors so they can be swallowed without masking genuine route failures.
function isTeardownError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('has been closed') ||
    msg.includes('has been disposed') ||
    msg.includes('Target page, context or browser has been closed')
  );
}

/**
 * Proactive inter-request pacing (deliberate request rate-limiting, NOT a UI wait — it paces the
 * suite to match the server's throughput budget). No-op when pacing is 0.
 */
export async function paceUploads(cfg: NetworkResilienceConfig): Promise<void> {
  const ms = withDefaults(cfg).uploadPacingMs;
  if (ms > 0) await sleep(ms);
}

/**
 * Install the rate-limit retry interceptor on a single page. Idempotent per page in effect;
 * call for every extra page/context a test or walk opens.
 */
export async function installRateLimitResilience(
  page: Page,
  ctx: TenantContext,
  cfg: NetworkResilienceConfig,
): Promise<void> {
  const resolved = withDefaults(cfg);
  const { maxRetries, baseDelayMs, maxDelayMs, retryStatuses, cdnRateLimits } = resolved;
  const slowEndpointRe = new RegExp(resolved.slowEndpointPattern);
  const retryable = new Set(retryStatuses);
  const log = logger.for(ctx.tenantId);

  await page.route('**/*', async (route) => {
    try {
      if (!GUARDED_RESOURCE_TYPES.has(route.request().resourceType())) {
        await route.continue();
        return;
      }

      let attempt = 0;

      for (;;) {
        let response: APIResponse;
        try {
          // Slow endpoints get a longer fetch timeout so they outlive the API gateway limit
          // instead of tripping the default action timeout first.
          response = slowEndpointRe.test(route.request().url())
            ? await route.fetch({ timeout: resolved.slowEndpointFetchTimeoutMs })
            : await route.fetch();
        } catch (err) {
          if (isTeardownError(err)) return;
          // Network-layer failure (DNS, connection reset). Hand back to Playwright so the
          // real error surfaces — masking it here would hide genuine connectivity faults.
          await route.continue();
          return;
        }

        const status = response.status();
        const shouldRetry = retryable.has(status) || isCdnRateLimit(response, cdnRateLimits);

        if (!shouldRetry || attempt >= maxRetries) {
          await route.fulfill({ response });
          return;
        }

        attempt += 1;
        const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
        const delayMs = retryAfterMs(response) ?? backoff + jitter(baseDelayMs);

        log.warn('rate-limit.retry', {
          url: route.request().url(),
          method: route.request().method(),
          status,
          attempt,
          maxRetries,
          delayMs,
        });

        await sleep(delayMs);
      }
    } catch (err) {
      // The handler raced context teardown (fulfil/continue after close). The page is going
      // away, so the request is moot — swallow ONLY teardown errors; re-throw anything genuine.
      if (isTeardownError(err)) return;
      throw err;
    }
  });
}

/**
 * Page-level 429 recovery: wait, then reload once, debounced per throttle episode. A 429 only
 * ever reaches the PAGE when retries were exhausted or it arrived on an unguarded document
 * navigation — the SPA then renders its "wait and refresh" state and does not self-recover.
 * COMPLEMENTS installRateLimitResilience — it does not replace the silent retry.
 */
export function installRateLimitPageReload(
  page: Page,
  ctx: TenantContext,
  cfg: NetworkResilienceConfig,
): void {
  const { reloadOnRateLimit, reloadWaitMs } = withDefaults(cfg);
  if (!reloadOnRateLimit) return;
  const log = logger.for(ctx.tenantId);

  let recovering = false;

  page.on('response', (response) => {
    if (response.status() !== RATE_LIMITED_STATUS || recovering) return;
    recovering = true;

    // Fire-and-forget: the listener cannot be async-awaited by the test, so the wait+reload runs
    // in the background; the recovering flag prevents stacking reloads.
    void (async () => {
      try {
        log.warn('rate-limit.page-reload', {
          url: response.url(),
          status: RATE_LIMITED_STATUS,
          reloadWaitMs,
        });
        await sleep(reloadWaitMs);
        if (page.isClosed()) return; // page torn down during the wait — skip the reload
        await page.reload({ waitUntil: 'domcontentloaded' });
      } catch (err) {
        if (!isTeardownError(err)) {
          log.warn('rate-limit.page-reload.failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        recovering = false;
      }
    })();
  });
}

export const networkResilienceCapability: TenantCapability<NetworkResilienceConfig> = {
  name: 'networkResilience',
  validate(cfg) {
    const errors: string[] = [];
    const resolved = withDefaults(cfg);
    try {
      new RegExp(resolved.slowEndpointPattern);
    } catch {
      errors.push(
        `networkResilience.slowEndpointPattern is not a valid regex: "${resolved.slowEndpointPattern}"`,
      );
    }
    if (resolved.baseDelayMs > resolved.maxDelayMs) {
      errors.push('networkResilience.baseDelayMs must not exceed maxDelayMs');
    }
    return errors;
  },
  async wire(page, ctx, cfg) {
    await installRateLimitResilience(page, ctx, cfg);
    installRateLimitPageReload(page, ctx, cfg);
  },
};
