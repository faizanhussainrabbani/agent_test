/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-19
 */

/**
 * src/support/repo-root.ts — consumer-repo root resolution for the packaging split
 * (ADR-0007 §5 / analysis §4.4). TS twin of scripts/lib/repo-root.cjs — see that file's header
 * for the full rationale: packaged modules run from node_modules inside a CLIENT repo, so
 * __dirname-relative paths point into the package; the repo that holds config/, .env.tenants/,
 * data/ is found by walking up from process.cwd() to the nearest package.json instead.
 */

import fs from 'node:fs';
import path from 'node:path';

export function resolveRepoRoot(fallback?: string): string {
  let dir = process.cwd();
  for (;;) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return fallback ?? process.cwd();
    dir = parent;
  }
}
