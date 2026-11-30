/**
 * The sign-in accounts ("personas"), read from the environment or the local .env (see
 * .env.example). Only this file reads them: a sign-in page object calls `credentialsFor`, and specs
 * never hold or read a credential.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { STEP_S, totp } from './totp';

/** The account every scenario uses unless it names another (`@as:<name>`). */
export const DEFAULT_PERSONA = 'default';

/** This run's saved sessions and the one-time codes used lately: git-ignored, never shipped. */
export const AUTH_DIR = path.join(__dirname, '..', '..', 'playwright', '.auth');
export const USED_CODES_DIR = path.join(AUTH_DIR, 'used-codes');

/** A code with less time left than this may expire while it is typed: wait for the next one. */
const MIN_CODE_LEFT_MS = 5_000;

/** The env keys of a persona: `default` uses USER_*, `store-manager` PERSONA_STORE_MANAGER_*. */
export function accountKeys(persona: string): { email: string; password: string; totp: string } {
  const stem =
    persona === DEFAULT_PERSONA
      ? 'USER'
      : `PERSONA_${persona.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
  return { email: `${stem}_EMAIL`, password: `${stem}_PASSWORD`, totp: `${stem}_TOTP` };
}

/**
 * A persona's user name and password, and `oneTimeCode` when the account has a one-time-code
 * secret (`<stem>_TOTP`). The error names the missing keys, never a value.
 */
export function credentialsFor(persona: string = DEFAULT_PERSONA): {
  email: string;
  password: string;
  oneTimeCode?: () => Promise<string>;
} {
  const keys = accountKeys(persona);
  const email = process.env[keys.email];
  const password = process.env[keys.password];
  if (!email || !password) {
    const missing = [!email && keys.email, !password && keys.password].filter(Boolean);
    throw new Error(`No account "${persona}": ${missing.join(' and ')} not set (see .env.example)`);
  }
  const secret = process.env[keys.totp];
  return {
    email,
    password,
    ...(secret ? { oneTimeCode: () => unusedCode(keys.totp, secret) } : {}),
  };
}

/**
 * The account's current code, used once. Many sites refuse a code a second time, and one account
 * signs in more than once in a row (its saved session, a sign-in test, the next run), so one sign-in
 * claims each 30-second window's code (a marker file) and the next waits for a new window.
 */
async function unusedCode(key: string, secret: string): Promise<string> {
  fs.mkdirSync(USED_CODES_DIR, { recursive: true });
  for (;;) {
    const now = Date.now();
    const window = Math.floor(now / 1000 / STEP_S);
    const left = (window + 1) * STEP_S * 1000 - now;
    if (left >= MIN_CODE_LEFT_MS) {
      try {
        fs.closeSync(fs.openSync(path.join(USED_CODES_DIR, `${key}-${window}`), 'wx'));
        return totp(secret, now);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    await waitUncounted(left + 100);
  }
}

/** Waits `ms` without using up the running test's time (a code's window, another's sign-in). */
export async function waitUncounted(ms: number): Promise<void> {
  const info = test.info();
  if (info.timeout > 0) info.setTimeout(info.timeout + ms);
  await new Promise((resolve) => setTimeout(resolve, ms));
}
