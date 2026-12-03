/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-09-21
 *
 * src/support/capabilities/blast-radius.ts — what a walk is allowed to do to a customer's
 * environment, declared per tenant and enforced at runtime (IR-070, IR-071, IR-073).
 *
 * WHAT THIS IS ACTUALLY ABOUT
 * ---------------------------
 * A planner walk and a test run drive a real browser against a customer's real environment. Until
 * now the only thing bounding either was the scenario text: an agent that decided to follow an
 * outbound link, a spec that looped, or a page that fired analytics to a third party all did so
 * unremarked. The customer was told which URL we would test, and that was a statement of intent
 * with nothing behind it.
 *
 * Three declarations, each enforced rather than trusted:
 *
 *   allowedHosts   (IR-070) the hosts a walk may reach. Everything else is ABORTED at the network
 *                  layer, so a redirect to a payment provider, an embedded third-party widget, or an
 *                  agent following a link off the application under test cannot generate traffic
 *                  against somebody who never agreed to be tested.
 *
 *   maxRequests    (IR-071) a ceiling on requests per page. A pathological scenario — a retry loop,
 *                  an infinite scroll, a spec the healer rewrote badly — is otherwise unbounded
 *                  traffic against a customer's environment, and the first they know is their own
 *                  monitoring.
 *
 *   dataClass      (IR-073) whether the target holds real data: `synthetic` · `masked` · `real`.
 *                  Declared because everything else downstream depends on it and nothing recorded
 *                  it. `real` additionally requires an explicit acknowledgement, so nobody arrives
 *                  at it by leaving a field blank.
 *
 * WHY ABORT AND NOT JUST LOG
 * --------------------------
 * A log of requests we should not have made is a record of the harm, written after it. The failure
 * this prevents — traffic against a host the customer did not nominate — cannot be undone by
 * noticing it afterwards, so the route handler aborts. Blocked attempts are counted and logged, so
 * an over-tight allowlist surfaces as a test failure with an explanation rather than as a mystery.
 *
 * WHAT IT CANNOT DO
 * -----------------
 * This wires Playwright pages. The planner's MCP browser is driven out of process and does not pass
 * through this hook, so for the walk the allowlist is enforced by `assertTargetAllowed` at dispatch
 * instead — the target URL is checked against the same list before an agent is ever started. Said
 * plainly here because a half-enforced boundary that reads as whole is worse than a documented one.
 */

import type { Page, Route } from '@playwright/test';

import { logger } from '../logger';
import type { TenantContext } from '../tenant-context';
import type { TenantCapability } from './types';

export type DataClass = 'synthetic' | 'masked' | 'real';

export interface BlastRadiusConfig {
  /** Hosts a walk may reach. Exact host match, or a leading `.` for "this domain and below". */
  allowedHosts?: string[];
  /** Ceiling on requests per page. 0 or absent disables the count. */
  maxRequests?: number;
  /** What the target environment holds. */
  dataClass?: DataClass;
  /** Required when `dataClass` is `real` — a person's name or ticket, recorded deliberately. */
  realDataAcknowledgedBy?: string;
}

const DATA_CLASSES: DataClass[] = ['synthetic', 'masked', 'real'];

/**
 * Is `host` inside the allowlist?
 *
 * `.example.com` matches `example.com` and any subdomain; a bare `example.com` matches only itself.
 * The leading-dot form is explicit rather than implied, because "allow example.com" reading as
 * "allow anything under example.com" is how an allowlist quietly stops being one.
 */
export function hostAllowed(host: string, allowed: string[]): boolean {
  const target = host.toLowerCase().replace(/:\d+$/, '');
  return allowed.some((entry) => {
    const pattern = entry.toLowerCase().trim().replace(/:\d+$/, '');
    if (pattern.startsWith('.')) {
      const domain = pattern.slice(1);
      return target === domain || target.endsWith(`.${domain}`);
    }
    return target === pattern;
  });
}

/**
 * Throws when `url` is outside the allowlist — the walk-side half of IR-070.
 *
 * Exported for the orchestrator's dispatch check, which is where a planner walk is stopped: the MCP
 * browser never passes through the route handler below, so without this the allowlist would cover
 * test runs and silently not cover walks.
 */
export function assertTargetAllowed(url: string, allowed: string[] | undefined): void {
  if (!allowed || allowed.length === 0) return;
  let host: string;
  try {
    host = new URL(url).host;
  } catch {
    throw new Error(
      `blast-radius: ${url} is not a URL, so it cannot be checked against the allowlist`,
    );
  }
  if (!hostAllowed(host, allowed)) {
    throw new Error(
      `blast-radius: ${host} is not in this tenant's allowedHosts (${allowed.join(', ')}). ` +
        'Add it deliberately, or point the project at a host the customer nominated.',
    );
  }
}

export const blastRadiusCapability: TenantCapability<BlastRadiusConfig> = {
  name: 'blastRadius',

  validate(cfg) {
    const problems: string[] = [];
    if (cfg.allowedHosts !== undefined) {
      if (!Array.isArray(cfg.allowedHosts) || cfg.allowedHosts.some((h) => typeof h !== 'string')) {
        problems.push('allowedHosts must be an array of strings');
      } else if (cfg.allowedHosts.length === 0) {
        // An empty list would read as "allow nothing" and behave as "allow everything", which is
        // the most dangerous possible disagreement between a declaration and its enforcement.
        problems.push(
          'allowedHosts is present but empty — omit it entirely to mean "unrestricted"',
        );
      }
    }
    if (
      cfg.maxRequests !== undefined &&
      (!Number.isInteger(cfg.maxRequests) || cfg.maxRequests < 0)
    ) {
      problems.push('maxRequests must be a non-negative integer (0 disables the ceiling)');
    }
    if (cfg.dataClass !== undefined && !DATA_CLASSES.includes(cfg.dataClass)) {
      problems.push(`dataClass must be one of ${DATA_CLASSES.join(' | ')}`);
    }
    if (cfg.dataClass === 'real' && !cfg.realDataAcknowledgedBy?.trim()) {
      // The whole point of declaring a data class is that `real` cannot be arrived at by accident.
      problems.push(
        'dataClass "real" requires realDataAcknowledgedBy — name the person or ticket that ' +
          'accepted testing against real data',
      );
    }
    return problems;
  },

  async wire(page: Page, ctx: TenantContext, cfg: BlastRadiusConfig) {
    const allowed = cfg.allowedHosts ?? [];
    const ceiling = cfg.maxRequests ?? 0;
    if (allowed.length === 0 && ceiling === 0) return;

    let seen = 0;
    let blockedHosts = 0;
    let blockedVolume = 0;

    await page.route('**/*', async (route: Route) => {
      const url = route.request().url();

      if (allowed.length > 0) {
        let host: string;
        try {
          host = new URL(url).host;
        } catch {
          host = '';
        }
        // A URL we cannot parse is not evidence that it is safe. `data:` and `blob:` never leave
        // the browser, so they are allowed through; anything else unparseable is refused.
        if (!host) {
          if (!/^(?:data|blob|about):/i.test(url)) {
            blockedHosts += 1;
            await route.abort('blockedbyclient');
            return;
          }
        } else if (!hostAllowed(host, allowed)) {
          blockedHosts += 1;
          if (blockedHosts <= 5) {
            logger.warn(
              `[blast-radius] blocked ${host} — outside this tenant's allowedHosts. ` +
                'Nothing was sent to it.',
            );
          }
          await route.abort('blockedbyclient');
          return;
        }
      }

      seen += 1;
      if (ceiling > 0 && seen > ceiling) {
        blockedVolume += 1;
        if (blockedVolume === 1) {
          logger.warn(
            `[blast-radius] this page has made ${ceiling} requests, which is its declared ` +
              'maxRequests. Further requests are being aborted — a scenario that needs more than ' +
              'this is looping, or the ceiling is wrong.',
          );
        }
        await route.abort('blockedbyclient');
        return;
      }

      await route.continue();
    });

    page.once('close', () => {
      if (blockedHosts || blockedVolume) {
        logger.warn(
          `[blast-radius] page closed having blocked ${blockedHosts} off-allowlist request(s) ` +
            `and ${blockedVolume} over-ceiling request(s) for tenant ${ctx.tenantId}.`,
        );
      }
    });
  },
};
