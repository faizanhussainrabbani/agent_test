/**
 * Saved sessions: a spec whose tests start signed in imports `test` (and `expect`) from here and
 * sets `test.use({ signedInAs: '<persona>' })`. The first test of the run that needs a persona
 * signs it in with `signIn(page, persona)`, exported by its theme's
 * `tests/pages/<theme>/sign.in.page.ts`, and saves the session; every later one starts from it.
 * A run reuses the last run's session while it is young and the sign-in page object is unchanged
 * (global-setup.ts); otherwise it signs in afresh. The spec does not import the sign-in page object,
 * so mutating a spec does not break sign-in texts it never checks; the sign-in tests' own spec does.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  test as base,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { AUTH_DIR, waitUncounted } from './auth';
import { signInHash } from './global-setup';

export { expect } from '@playwright/test';

/** The sign-in page object's export: signs `persona` in and returns once the signed-in page shows. */
export type SignIn = (page: Page, persona: string) => Promise<void>;

const POLL_MS = 200;
/** A sign-in's own budget (a slow single sign-on takes over a minute), not charged to its test. */
const SIGN_IN_TIMEOUT_MS = 180_000;
/** A lock older than a sign-in can last was left by a worker that died: the next one takes over. */
const STALE_LOCK_MS = SIGN_IN_TIMEOUT_MS + 120_000;

const ROOT = path.join(__dirname, '..', '..');
const PAGES_DIR = path.join(ROOT, 'tests', 'pages');

/**
 * Each theme's `signIn`, loaded with this module: Playwright resolves the `@data/…` aliases only
 * while it loads a spec and what the spec imports, not later inside a fixture.
 */
const SIGN_INS = new Map(
  fs
    .readdirSync(PAGES_DIR, { withFileTypes: true })
    .filter((dir) => fs.existsSync(path.join(PAGES_DIR, dir.name, 'sign.in.page.ts')))
    .map((dir) => [
      dir.name,
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- the path is known at run time
      (require(path.join(PAGES_DIR, dir.name, 'sign.in.page.ts')) as { signIn?: unknown }).signIn,
    ]),
);

export const test = base.extend<{ signedInAs: string | undefined }>({
  signedInAs: [undefined, { option: true }],
  storageState: async (
    { signedInAs, storageState, browser, baseURL, ignoreHTTPSErrors },
    use,
    testInfo,
  ) => {
    if (!signedInAs) return use(storageState);
    const theme = path.relative(path.join(ROOT, 'tests', 'e2e'), testInfo.file).split(path.sep)[0];
    const signIn = themeSignIn(theme);
    await use(
      await savedSession(browser, signedInAs, theme, signIn, testInfo, {
        baseURL,
        ignoreHTTPSErrors,
      }),
    );
  },
  context: async ({ context, storageState }, use) => {
    if (typeof storageState === 'string') await restoreSessionStorage(context, storageState);
    await use(context);
  },
});

/** Puts the saved session's sessionStorage back in every page before its own scripts run (as classic's sessions.ts). */
async function restoreSessionStorage(context: BrowserContext, stateFile: string): Promise<void> {
  type Saved = { origin?: string; items?: Record<string, string> };
  let saved: Saved | undefined;
  try {
    saved = (JSON.parse(fs.readFileSync(`${stateFile}.meta`, 'utf8')) as { sessionStorage?: Saved })
      .sessionStorage;
  } catch {
    return; // no meta: nothing saved
  }
  if (!saved?.origin || !saved.items || !Object.keys(saved.items).length) return;
  await context.addInitScript((s: Required<Saved>) => {
    if (window.location.origin !== s.origin) return;
    for (const [key, value] of Object.entries(s.items)) {
      if (window.sessionStorage.getItem(key) === null) window.sessionStorage.setItem(key, value);
    }
  }, saved as Required<Saved>);
}

/** `signIn` of the spec's theme: tests/e2e/<theme>/… signs in with tests/pages/<theme>/sign.in.page.ts. */
function themeSignIn(theme: string): SignIn {
  const signIn = SIGN_INS.get(theme);
  if (typeof signIn !== 'function') {
    throw new Error(`signedInAs needs tests/pages/${theme}/sign.in.page.ts to export signIn`);
  }
  return signIn as SignIn;
}

/** The persona's session file: one worker signs in (a lock folder), the others wait. */
async function savedSession(
  browser: Browser,
  persona: string,
  theme: string,
  signIn: SignIn,
  testInfo: TestInfo,
  options: BrowserContextOptions,
): Promise<string> {
  const file = path.join(AUTH_DIR, `${persona}.json`);
  const lock = `${file}.lock`;
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  for (;;) {
    if (fs.existsSync(file)) return file;
    try {
      fs.mkdirSync(lock);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (Date.now() - lockedAt(lock) > STALE_LOCK_MS)
        fs.rmSync(lock, { recursive: true, force: true });
      await waitUncounted(POLL_MS);
      continue;
    }
    // Not a fixture `timeout`: waitUncounted (a code's window) would reset that to the test's.
    const budget = testInfo.timeout > 0 ? SIGN_IN_TIMEOUT_MS : 0;
    const started = Date.now();
    testInfo.setTimeout(testInfo.timeout + budget);
    try {
      const context = await browser.newContext(options);
      try {
        const page = await context.newPage();
        await signIn(page, persona);
        // What global-setup.ts checks before a later run reuses this session, plus the signed-in
        // page's sessionStorage: storageState leaves it out, and a Microsoft sign-in keeps tokens there.
        const meta = {
          theme,
          signInHash: signInHash(theme),
          savedAt: Date.now(),
          // A page with no origin (about:blank) has no readable sessionStorage: then nothing is kept.
          sessionStorage: await page
            .evaluate(() => ({
              origin: location.origin,
              items: Object.fromEntries(Object.entries(sessionStorage)),
            }))
            .catch(() => undefined),
        };
        fs.writeFileSync(`${file}.meta`, JSON.stringify(meta));
        // Written aside, then renamed: a waiting worker never reads half a file.
        await context.storageState({ path: `${file}.part`, indexedDB: true });
        fs.renameSync(`${file}.part`, file);
      } finally {
        // After a timeout Playwright has closed it already; that error would hide the sign-in's own.
        await context.close().catch(() => undefined);
      }
      return file;
    } finally {
      fs.rmSync(lock, { recursive: true, force: true });
      if (budget)
        testInfo.setTimeout(testInfo.timeout - budget + Math.min(Date.now() - started, budget));
    }
  }
}

function lockedAt(lock: string): number {
  try {
    return fs.statSync(lock).mtimeMs;
  } catch {
    return Date.now(); // released meanwhile
  }
}
