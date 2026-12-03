/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-04-15
 * @updated   2026-09-21
 */

/**
 * tests/core/logger.ts — re-export of the one real logger (`src/support/logger.ts`).
 *
 * This used to be a SECOND, independent implementation. The two were near-identical to read, which
 * is exactly why the difference mattered and nobody noticed it: only the support one redacts
 * registered tenant secrets. Everything under `src/support/` used that one; every Page Object used
 * this one, through `BasePage`. So `logger.info('page.goto', { target })` — where `target` is a
 * fully-resolved URL, and a URL can carry a SAS token or a magic-link credential in its query
 * string — emitted unmasked, for every page a test opened.
 *
 * Kept as a file rather than deleted because `@core/logger` is part of the published package
 * surface (`./core/*` in package-framework.cjs), so client repos and generated Page Objects may
 * import it by that path. Delegating keeps that path working and gives it redaction; there is now
 * one implementation, and adding a masked value anywhere masks it everywhere.
 *
 * The re-exported logger is a strict superset of what this file used to export — same
 * trace/debug/info/warn/error, plus `for(tenant, slug)` — so no caller needs to change.
 */

export { logger, registerSecrets, redactDeep } from '../../src/support/logger';
export type { Logger } from '../../src/support/logger';
