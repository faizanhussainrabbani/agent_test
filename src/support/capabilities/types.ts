/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/capabilities/types.ts — the shared capability interface (analysis §8.2).
 *
 * One global implementation per concern, switched on per tenant by the `capabilities{}` block in
 * config/tenants/<tenantId>.json: key present → hooks run for that tenant; key absent → the
 * module never loads. Adding a tenant challenge (SSO login, DB seeding, VPN health-check, …) is
 * one new module implementing this interface plus its schema entry — no other tenant, agent, or
 * orchestrator code is touched.
 *
 * §8.4 rule 4: a capability NEVER reads ambient process.env — it receives the TenantContext
 * (whose `secret()` is backed by the tenant's own env file) and its validated config block.
 * `npm run lint:tenants` enforces this mechanically.
 */

import type { Page } from '@playwright/test';
import type { TenantContext } from '../tenant-context';

export interface TenantCapability<C = unknown> {
  /** Key in config/tenants/<t>.json → capabilities{}. */
  name: string;
  /**
   * Config validation at registry load time — returns human-readable problems (empty = valid).
   * The structural contract also lives in config/tenants/tenant.schema.json; this hook holds the
   * checks a JSON schema can't express (and keeps runtime validation dependency-free).
   */
  validate(cfg: C, ctx: TenantContext): string[];
  /** Global-setup phase (once per run, before any test/walk). */
  setup?(ctx: TenantContext, cfg: C): Promise<void>;
  /** Per-page hook — installed on every page the framework opens, planner live-walk included. */
  wire?(page: Page, ctx: TenantContext, cfg: C): void | Promise<void>;
  /** Global-teardown phase. */
  teardown?(ctx: TenantContext, cfg: C): Promise<void>;
}
