/**
 * Runs once before each test run (playwright.config.ts): a persona's saved session is kept while it
 * is younger than SESSION_TTL_MS and its theme's sign-in page object is unchanged since it was made
 * (`<persona>.json.meta`); every other file is removed, so a changed sign-in signs in afresh and a
 * broken one fails its tests. Codes used in the last minute stay marked: a site may refuse a code
 * twice.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AUTH_DIR, USED_CODES_DIR } from './auth';
import { STEP_S } from './totp';

/** Classic's session lifetime: an older saved session may have expired on the site. */
const SESSION_TTL_MS = 30 * 60_000;

/** What a saved session was made with, written next to it as `<persona>.json.meta` (session.ts). */
type SessionMeta = { theme: string; signInHash: string; savedAt: number };

/** The hash of `tests/pages/<theme>/sign.in.page.ts`, or undefined when the theme has none yet. */
export function signInHash(theme: string): string | undefined {
  try {
    const file = path.join(__dirname, '..', 'pages', theme, 'sign.in.page.ts');
    return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  } catch {
    return undefined;
  }
}

export default function globalSetup(): void {
  fs.mkdirSync(USED_CODES_DIR, { recursive: true });
  const keep = new Set<string>();
  for (const name of fs.readdirSync(AUTH_DIR)) {
    if (name.endsWith('.json') && reusable(path.join(AUTH_DIR, `${name}.meta`))) {
      keep.add(name).add(`${name}.meta`);
    }
  }
  for (const name of fs.readdirSync(AUTH_DIR)) {
    const file = path.join(AUTH_DIR, name);
    if (file !== USED_CODES_DIR && !keep.has(name))
      fs.rmSync(file, { recursive: true, force: true });
  }
  const stale = Date.now() - 2 * STEP_S * 1000;
  for (const name of fs.readdirSync(USED_CODES_DIR)) {
    const file = path.join(USED_CODES_DIR, name);
    if (fs.statSync(file).mtimeMs < stale) fs.rmSync(file, { force: true });
  }
}

function reusable(metaFile: string): boolean {
  try {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as SessionMeta;
    const age = Date.now() - meta.savedAt;
    return (
      age >= 0 &&
      age < SESSION_TTL_MS &&
      typeof meta.signInHash === 'string' &&
      meta.signInHash === signInHash(meta.theme)
    );
  } catch {
    return false; // no meta (a session from before it), or a half-written one
  }
}
