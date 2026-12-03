/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-11-03
 */

/**
 * tests/core/sessions.ts — sign in as an account once, and reuse the session
 * (docs/improvements/multi-account-personas-plan-2026-11-03.md, D5–D7).
 *
 * A spec never signs in. It says who it runs as — `test.use(account('cashier', signIn))` — and
 * the `storageState` fixture (tests/core/base.test.ts) hands its browser context a saved session for
 * that account, made here the first time any test in the run needs it:
 *
 *   - **Lazily**, per account actually used. Signing every account in up front would sign in ones the
 *     run never touches and lock out any with a login limit.
 *   - **Once**, then reused until it is older than the TTL (`PERSONA_SESSION_TTL_MINUTES`, default
 *     30). Every calendar test did a full Microsoft sign-in before this ("log in once per suite").
 *   - **Atomically**: written to a temp file and renamed, so no reader sees a half-written session.
 *   - **Once across workers**: with more than one worker, the first to need an account signs in under
 *     `<state>.lock` and the others reuse its session (`acrossWorkers`), so an app with one session
 *     per account does not log one worker out when another signs in at the start of a run.
 *
 * The sign-in steps are the project's own page object — `tests/page-objects/<tenant>/sign-in.page.ts`,
 * or `tests/page-objects/sign-in.page.ts` for a project whose features are not themed — exporting
 * `signIn(page, persona)`, because they are application-specific. Everything here is generic.
 *
 * What a session holds: cookies, localStorage and IndexedDB (Playwright's storageState), and the
 * app's sessionStorage, which storageState leaves out and a Microsoft-sign-in SPA keeps its tokens in
 * — saved beside the state file and put back by `restoreSessionStorage`.
 *
 * Suites written before this signed in inside every test; orchestrator/sign_in_migration.py moves
 * them here on their next run.
 *
 * WHEN THE CREDENTIALS ARE NOT THERE. An agent's environment never holds an account's password
 * (orchestrator/browser_secrets.py), so a healer re-running a test cannot sign in. It does not need
 * to: the orchestrator's own run, which has the credentials, saved the session before any healer was
 * dispatched. A saved session older than the TTL is used anyway in that case, rather than failing a
 * run that has no way to make a newer one.
 */

import fs from 'node:fs';
import path from 'node:path';

import type { Browser, BrowserContext, Page } from '@playwright/test';

import type { Persona } from '../../src/support/tenant-context';

/** How a tenant signs in: its `sign-in.page.ts` default-shaped export. */
export type SignIn = (page: Page, persona: Persona) => Promise<void>;

const DEFAULT_TTL_MINUTES = 30;

/** Minutes a saved session is trusted for. Shorter for an app with short sessions. */
export function sessionTtlMs(): number {
  const minutes = Number(process.env.PERSONA_SESSION_TTL_MINUTES);
  return (Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_TTL_MINUTES) * 60_000;
}

/** Whether a saved session exists and is younger than the TTL. */
export function isFresh(file: string, now: number = Date.now()): boolean {
  try {
    return now - fs.statSync(file).mtimeMs < sessionTtlMs();
  } catch {
    return false;
  }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The second-level labels a country registry sells names under: `org.pk`, `co.uk`, `com.au`. */
const REGISTRY_SECOND_LEVEL = new Set(['ac', 'co', 'com', 'edu', 'gov', 'net', 'org']);

/**
 * Whether `domain` is one anybody can register names under, so sharing it says nothing about who owns
 * a host: a single label (`com`), or a registry's second level under a two-letter country code
 * (`org.pk`, `co.uk`, `com.au`). A short rule, not the Public Suffix List — enough for this check,
 * which only decides whether a sign-in finished, and errs towards "not the app".
 */
function isPublicSuffix(domain: string): boolean {
  const labels = domain.split('.');
  return (
    labels.length < 2 ||
    (labels.length === 2 && /^[a-z]{2}$/.test(labels[1]) && REGISTRY_SECOND_LEVEL.has(labels[0]))
  );
}

/**
 * Whether a page host belongs to the app at `appHost`: the same host, either one a subdomain of the
 * other, or both under the app's parent domain (`qa-oms.tcf.org.pk` and `app.tcf.org.pk`). Ports
 * are ignored. An identity provider — `login.microsoftonline.com` — is none of these. A shared
 * domain anybody can register under (`com`, `org.pk`, `co.uk`) never counts as the app's own.
 */
export function sameSite(pageHost: string, appHost: string): boolean {
  const a = pageHost.toLowerCase();
  const b = appHost.toLowerCase();
  if (a === b || (LOOPBACK.has(a) && LOOPBACK.has(b))) return true;
  if (a.endsWith(`.${b}`) || (b.endsWith(`.${a}`) && !isPublicSuffix(a))) return true;
  const parent = b.split('.').slice(1).join('.');
  return !isPublicSuffix(parent) && a.endsWith(`.${parent}`);
}

/** A path segment that only a sign-in page has. Matched whole, so `/authors` is not one. */
const SIGN_IN_SEGMENT =
  /^(log-?in|log-?on|sign-?in|sign_in|auth|authorize|oauth2?|sso|saml|adfs)$/i;

/**
 * Why the browser is not signed in after a sign-in hook returned, or null when it looks signed in.
 *
 * A hook that returns too early would otherwise have its page saved as the account's session and
 * reused for the whole TTL. TCF OMS, 2026-11-05: the hook waited for "the app's own host", which its
 * starting page `/login` already was, so it returned before Microsoft had signed anyone in; that
 * session was saved, every test landed on /login, and two repair rounds were spent on code they
 * never got to run. Only the origin and path are reported: a sign-in URL's query can carry a code.
 */
export function signInProblem(url: string, baseURL?: string): string | null {
  let where: URL;
  try {
    where = new URL(url);
  } catch {
    return 'the browser is not on a page of the app';
  }
  // A hook that signs in through the API, or sets cookies, can leave the page on about:blank; the
  // context's storage is what is saved, so there is no page to judge.
  if (where.protocol !== 'http:' && where.protocol !== 'https:') return null;
  const shown = `${where.origin}${where.pathname}`;
  if (baseURL) {
    try {
      const app = new URL(baseURL);
      if (!sameSite(where.hostname, app.hostname)) {
        return `the browser is still on ${shown}, not the app (${app.origin})`;
      }
    } catch {
      // an unparseable baseURL says nothing either way
    }
  }
  if (where.pathname.split('/').some((segment) => SIGN_IN_SEGMENT.test(segment))) {
    return `the browser is still on the sign-in page ${shown}`;
  }
  return null;
}

/** One sign-in per account per worker, even when several tests ask at once. */
const pending = new Map<string, Promise<string>>();

/**
 * The lock's timings. The wait happens in the test's own `storageState` fixture, so it counts toward
 * the test's 60 s timeout (playwright.config.ts). The holder refreshes its lock every HEARTBEAT_MS
 * while it signs in, so a lock not refreshed for LOCK_STALE_MS belongs to a worker that died (a Stop,
 * a restart) however slow sign-in is.
 */
const HEARTBEAT_MS = 5_000;
const LOCK_STALE_MS = 20_000;
/** How long a worker waits for another's sign-in before giving up the test with a clear message. */
const LOCK_WAIT_MS = 40_000;

/**
 * One sign-in per account across ALL of a run's workers, not one per worker. With two workers both
 * signed the same account in, and an app that keeps one session per account (many do) logged the
 * first worker out mid-test. So the first worker to need the account takes the lock, signs in and
 * saves; the others wait and use what it saved.
 *
 * The lock is a numbered generation, `<state>.lock.<n>`, and the holder is whoever created the
 * highest one. Taking it is creating the next number exclusively (`wx`): `.lock.0` when there is none,
 * `.lock.<n+1>` when `.lock.<n>` has not been refreshed for LOCK_STALE_MS. Only one worker can create
 * a given number, so a takeover needs no marker and nothing is ever removed by a worker that does not
 * own it: a holder removes its own generation when it is done (and, once it holds, the older ones,
 * which are stale or released). The two designs before this let two workers sign in at once when
 * several met a stale lock, because a lock or a marker was removed by path after being judged stale
 * (review and second review of #57).
 *
 * A worker that has waited LOCK_WAIT_MS for a holder still signing in does not sign in beside it
 * (that is the second session the lock exists to prevent): it fails its test with a message saying
 * so, and its retry finds the session the holder saved. Every pass of the wait sleeps `pollMs`.
 *
 * Not covered: a saved session that reaches its TTL in the middle of a run. The worker that next
 * needs it signs in again under the lock, while another worker's test may still be using the old
 * session; on an app with one session per account that test can be logged out. Sessions last
 * PERSONA_SESSION_TTL_MINUTES (30 by default), far longer than one suite runs.
 */
export async function acrossWorkers(
  file: string,
  signInNow: () => Promise<string>,
  timing: { staleMs?: number; waitMs?: number; pollMs?: number; heartbeatMs?: number } = {},
): Promise<string> {
  const dir = path.dirname(file);
  const prefix = `${path.basename(file)}.lock.`;
  const staleMs = timing.staleMs ?? LOCK_STALE_MS;
  const waitMs = timing.waitMs ?? LOCK_WAIT_MS;
  const deadline = Date.now() + waitMs;
  fs.mkdirSync(dir, { recursive: true });
  for (;;) {
    const top = generations(dir, prefix).at(-1);
    let next: number | null = top === undefined ? 0 : null;
    if (top !== undefined) {
      // One that cannot be looked up (released since the listing, or not a file a worker made, like
      // a dangling link) is taken as stale: going round again at once spun with the loop blocked.
      if (!refreshedWithin(path.join(dir, prefix + top), staleMs)) next = top + 1;
    }
    if (next !== null) {
      const mine = path.join(dir, prefix + next);
      let fd: number | undefined;
      try {
        fd = fs.openSync(mine, 'wx');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
      if (fd !== undefined) {
        fs.closeSync(fd);
        // Stamped from this clock at once: on a network share the create's mtime is the file server's,
        // and staleness is judged against Date.now() (review of #57).
        const created = new Date();
        try {
          fs.utimesSync(mine, created, created);
        } catch {
          // the server's time stands until the first heartbeat
        }
        // A worker that listed long ago can create a number beside a live holder's (after that one
        // was released and another started over, or past it): any other live generation means this
        // one steps back, and waits like any other waiter (the saved session, the deadline, a pause).
        const others = generations(dir, prefix).filter((n) => n !== next);
        if (others.some((n) => refreshedWithin(path.join(dir, prefix + n), staleMs))) {
          fs.rmSync(mine, { force: true });
          fd = undefined;
        }
      }
      if (fd !== undefined) {
        const others = generations(dir, prefix).filter((n) => n !== next);
        for (const n of others) {
          try {
            fs.rmSync(path.join(dir, prefix + n), { force: true, recursive: true }); // all stale
          } catch {
            // an entry no worker made, that cannot be removed: it is stale, and no longer listed first
          }
        }
        const beat = setInterval(() => {
          const now = new Date();
          try {
            fs.utimesSync(mine, now, now);
          } catch {
            // gone: nothing to keep fresh
          }
        }, timing.heartbeatMs ?? HEARTBEAT_MS);
        beat.unref();
        try {
          return isFresh(file) ? file : await signInNow(); // another worker may have finished first
        } finally {
          clearInterval(beat);
          fs.rmSync(mine, { force: true }); // this generation is this worker's alone
        }
      }
    }
    if (isFresh(file)) return file;
    if (Date.now() > deadline) {
      throw new Error(
        `[sessions] another worker has been signing in as this account for over ${Math.round(
          waitMs / 1000,
        )} s (${path.basename(file)}). Not signing in beside it: on an app with one session per ` +
          'account that logs the other worker out. This test fails; its retry uses the saved session, ' +
          'so it is reported as flaky: a slow sign-in (MFA), not the app.',
      );
    }
    // Random within half and one and a half polls, so two that created together do not meet again.
    const pause = (timing.pollMs ?? 500) * (0.5 + Math.random());
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
}

/** Whether a lock file was refreshed within `ms`; false for one that is gone. */
function refreshedWithin(lock: string, ms: number): boolean {
  try {
    return Date.now() - fs.statSync(lock).mtimeMs <= ms;
  } catch {
    return false;
  }
}

/** The lock generations present, lowest first. */
function generations(dir: string, prefix: string): number[] {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
    .map((name) => Number(name.slice(prefix.length)))
    .sort((a, b) => a - b);
}

export interface SessionRequest {
  browser: Browser;
  tenantId: string;
  persona: Persona;
  signIn: SignIn | undefined;
  /** Context options the sign-in page needs to reach the app — the project's own `use`. */
  contextOptions: { baseURL?: string; ignoreHTTPSErrors?: boolean };
  /** Told about every real sign-in, so a run's log shows how many there were. */
  onSignIn?: (persona: Persona, file: string) => void;
  /**
   * The run's worker count (`testInfo.config.workers`). With one there is no other worker to wait
   * for, so no lock is taken: a lock left by a killed run could only hold the next run up.
   */
  workers?: number;
}

/** The path to a signed-in session for this account, signing in only when there is none fresh. */
export async function ensureSession(request: SessionRequest): Promise<string> {
  const file = path.resolve(request.persona.storageStatePath);
  if (isFresh(file)) return file;
  const key = `${request.tenantId}/${request.persona.name}`;
  let inflight = pending.get(key);
  if (!inflight) {
    const signInNow = (): Promise<string> => signInAndSave(request, file);
    inflight = ((request.workers ?? 1) > 1 ? acrossWorkers(file, signInNow) : signInNow()).finally(
      () => pending.delete(key),
    );
    pending.set(key, inflight);
  }
  return inflight;
}

async function signInAndSave(request: SessionRequest, file: string): Promise<string> {
  const { persona, signIn, tenantId } = request;
  if (!persona.userEmail || !persona.password) {
    if (fs.existsSync(file)) return file; // stale, but nothing here can make a newer one
    throw new Error(
      `[sessions] cannot sign in as "${persona.name}" for tenant "${tenantId}": its email or ` +
        'password is not set for this run and there is no saved session. Add them in ' +
        'Settings → Accounts, then run the tests from the platform.',
    );
  }
  if (!signIn) {
    throw new Error(
      `[sessions] "${persona.name}" has to sign in, but this spec passed no signIn. Use ` +
        `test.use(account('${persona.name}', signIn)) with signIn from ` +
        `tests/page-objects/${tenantId}/sign-in.page.ts.`,
    );
  }

  const context = await request.browser.newContext(request.contextOptions);
  try {
    const page = await context.newPage();
    await signIn(page, persona);
    // Never save a sign-in that did not finish: it would be reused for the whole TTL.
    const problem = signInProblem(page.url(), request.contextOptions.baseURL);
    if (problem) {
      throw new Error(
        `[sessions] signing in as "${persona.name}" did not complete: ${problem}. The sign-in ` +
          `page object (tests/page-objects/${tenantId}/sign-in.page.ts) must end on a page only a ` +
          'signed-in user sees. Nothing was saved, so the next run signs in again.',
      );
    }
    await writeSession(page, file);
    request.onSignIn?.(persona, file);
    return file;
  } finally {
    await context.close();
  }
}

/** The page's sessionStorage, with the origin it belongs to; empty on a page that has none. */
async function sessionStorageOf(
  page: Page,
): Promise<{ origin: string; items: Record<string, string> }> {
  return page.evaluate(() => {
    try {
      return {
        origin: location.origin,
        items: Object.fromEntries(Object.entries(sessionStorage)),
      };
    } catch {
      return { origin: location.origin, items: {} }; // about:blank and data: have no storage
    }
  });
}

/**
 * Save `page`'s session to `file`: its sessionStorage beside it, then the context's cookies,
 * localStorage and IndexedDB. Each is written to a temp file and renamed, so a reader never sees half
 * of one.
 */
async function writeSession(page: Page, file: string): Promise<void> {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const stamp = `${process.pid}.${Date.now()}.tmp`;
  // sessionStorage first, so a state file is never newer than the session beside it: isFresh
  // reads the state file's age, and a state without its sessionStorage would read as signed in.
  const session = await sessionStorageOf(page);
  fs.writeFileSync(`${sessionFileFor(file)}.${stamp}`, JSON.stringify(session), 'utf-8');
  fs.renameSync(`${sessionFileFor(file)}.${stamp}`, sessionFileFor(file));
  // IndexedDB too: an SPA's sign-in library (MSAL, Firebase) keeps its tokens or their keys there.
  await page.context().storageState({ path: `${file}.${stamp}`, indexedDB: true });
  fs.renameSync(`${file}.${stamp}`, file);
}

/** The accounts this worker has already kept a session of for the healer: once each is enough. */
const keptForHealer = new Set<string>();

/**
 * On a platform run, keep the browser's session for the healer the platform may send next, so its
 * browser starts signed in (orchestrator/healer_session.py). The platform names a folder of the run's
 * own, outside the workspace, in `HEAL_SESSION_DIR`; anywhere else — a developer's terminal, the
 * client's CI — this does nothing.
 *
 * - Once per worker and account (`<account>.json`), from the first test that ends on the app past
 *   sign-in (`signInProblem`): a test on the sign-in page or about:blank keeps nothing. Not after
 *   every test, which cost each one a full state dump.
 * - Bounded by `timeoutMs`: a busy page or a large IndexedDB gives up, rather than turning a test
 *   that passed into a teardown timeout.
 * - Only the app's own cookies and origins (`sameSite`), never the identity provider's, which could
 *   sign in again long after the run.
 * - State and sessionStorage in ONE file, written and renamed together, so two workers cannot leave
 *   one account's cookies beside another's tokens.
 *
 * Works for every suite, including one that signs in inside each test and so never saves an
 * account's session (TCF OMS, 2026-11-17: the healer had no session to start from, stopped at
 * "Sign in with Microsoft", and reported a fix it never saw work). Returns whether it saved, for the
 * unit test. Never throws: a test's result must not depend on it.
 */
export async function keepSessionForHealer(
  page: Page,
  baseURL: string | undefined,
  account: string,
  dir: string | undefined = process.env.HEAL_SESSION_DIR,
  timeoutMs = 3000,
): Promise<boolean> {
  try {
    if (!dir || !baseURL || keptForHealer.has(account) || page.isClosed()) return false;
    const url = page.url();
    if (!/^https?:/i.test(url) || signInProblem(url, baseURL) !== null) return false;
    const file = path.join(path.resolve(dir), `${account.replace(/[^A-Za-z0-9._-]/g, '_')}.json`);
    let timer: NodeJS.Timeout | undefined;
    const saved = await Promise.race([
      saveForHealer(page, new URL(baseURL).hostname, file).then(
        () => true,
        () => false,
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    clearTimeout(timer);
    if (saved) keptForHealer.add(account);
    return saved;
  } catch {
    return false;
  }
}

async function saveForHealer(page: Page, appHost: string, file: string): Promise<void> {
  const own = (host: string): boolean => sameSite(host.replace(/^\./, ''), appHost);
  const sessionStorage = await sessionStorageOf(page);
  const state = await page.context().storageState({ indexedDB: true });
  const storageState = {
    cookies: state.cookies.filter((cookie) => own(cookie.domain)),
    origins: state.origins.filter((origin) => own(new URL(origin.origin).hostname)),
  };
  const kept = own(new URL(sessionStorage.origin).hostname) ? sessionStorage : null;
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify({ storageState, sessionStorage: kept }), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  fs.renameSync(temp, file);
}

/**
 * Where an account's sessionStorage is saved, beside its state file. Playwright's storageState holds
 * cookies, localStorage and IndexedDB but not sessionStorage, and an SPA that signs in with
 * Microsoft often keeps its tokens there — so a restored state alone would land signed out.
 */
export function sessionFileFor(stateFile: string): string {
  return stateFile.replace(/\.json$/, '') + '.session-storage.json';
}

/**
 * Put an account's saved sessionStorage back in every page of `context`, before the page's own
 * scripts run — Playwright's documented pattern. A value the page already set is left alone.
 */
export async function restoreSessionStorage(
  context: BrowserContext,
  stateFile: string,
): Promise<void> {
  let saved: { origin: string; items: Record<string, string> };
  try {
    saved = JSON.parse(fs.readFileSync(sessionFileFor(stateFile), 'utf-8'));
  } catch {
    return; // nothing saved, or a session from before this existed
  }
  if (!saved?.origin || !saved.items || Object.keys(saved.items).length === 0) return;
  await context.addInitScript((s: { origin: string; items: Record<string, string> }) => {
    if (window.location.origin !== s.origin) return;
    for (const [key, value] of Object.entries(s.items)) {
      if (window.sessionStorage.getItem(key) === null) window.sessionStorage.setItem(key, value);
    }
  }, saved);
}
