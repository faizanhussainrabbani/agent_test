/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-11-12
 */

/**
 * tests/core/test-data.ts — the one place a spec's generated input data comes from.
 *
 * A feature file names the data a user types as a parameter (`{{uniqueEmailAddress}}`), and a
 * spec that types a fixed value instead fails the second time it runs against the same
 * environment: the application rejects the e-mail address, the customer name or the reference
 * because the first run already registered it. Every CI pipeline runs a suite more than once, so
 * that failure is a certainty, not a risk.
 *
 * Before this module there was no shared generator, so each feature's authoring agents wrote their
 * own: `Date.now()` in one factory, `Math.random()` in another, each with its own idea of what makes
 * a value unique. This is the shared one. A tenant's factories in `data/factories/` build on it —
 * they decide what a CUSTOMER looks like; this decides how a value is made unique.
 *
 * UNIQUE PER EXECUTION. A value is built from the time the test process started, a random tag for
 * that process (each Playwright worker is its own process) and a counter, so no two calls in one
 * run return the same value, and two runs or two workers starting in the same second differ in
 * their tags.
 *
 * FIXED LENGTH. Every part has a fixed width, so a value is as long on a worker's ten-thousandth
 * call as on its first, and a length limit that fits once always fits. The counter has three
 * characters; when it runs out, the process draws a new tag and starts again.
 *
 * MARKED. The unique part of every text value starts with `TEST_DATA_MARKER` (`qaauto`, in the
 * value's own case), whatever prefix a caller adds, so data an automated run created can be told
 * from real records (test-data-cleanup playbook, "Sentinel pattern"). Digits cannot carry it: a
 * numeric value is unmarked.
 *
 * No dependency: a data library would be a new package for what is a few lines of string building.
 */

import { randomInt } from 'node:crypto';

/**
 * Where every generated text value's unique part starts, so automation data can be found and cleaned
 * up. Six letters, not two: `qa` alone is in plenty of real names and words. Matched without case
 * (a reference upper-cases it, a surname capitalises it).
 */
export const TEST_DATA_MARKER = 'qaauto';

/** A domain reserved for examples (RFC 2606): nothing is ever delivered to it. */
export const DEFAULT_EMAIL_DOMAIN = 'example.com';

// Seconds since 2026-01-01, not since 1970: six base-36 characters cover the next 69 years, six
// letters the next nine. Past that the seconds wrap (`encode` keeps the width), and a clash needs the
// same second, wrapped, and the same random tag.
const EPOCH_SECONDS = Date.UTC(2026, 0, 1) / 1000;
const PROCESS_SECONDS = Math.max(0, Math.floor(Date.now() / 1000 - EPOCH_SECONDS));
// Three characters of counter in either alphabet: 26 ** 3 is the smaller, so both fit.
const COUNTER_LIMIT = 26 ** 3;
// Five letters; a token keeps four base-36 characters of it (`encode` keeps the lowest digits), so
// two processes starting in the same second clash about once in 1.7 million (letters: 12 million).
const TAG_LIMIT = 26 ** 5;
let tag = randomInt(TAG_LIMIT);
let counter = 0;

function next(): { seconds: number; tag: number; count: number } {
  counter += 1;
  if (counter >= COUNTER_LIMIT) {
    // A new tag rather than a wider counter, so the length never changes; never the same tag again.
    const previous = tag;
    while (tag === previous) tag = randomInt(TAG_LIMIT);
    counter = 1;
  }
  return { seconds: PROCESS_SECONDS, tag, count: counter };
}

/** `value` in `alphabet`, exactly `width` characters: the lowest digits when it is wider. */
function encode(value: number, alphabet: string, width: number): string {
  let out = '';
  let rest = value;
  for (let i = 0; i < width; i += 1) {
    out = alphabet[rest % alphabet.length] + out;
    rest = Math.floor(rest / alphabet.length);
  }
  return out;
}

const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/** A value no other call in this run returns: `qaauto`, then 13 lower-case letters and digits. */
export function uniqueToken(): string {
  const { seconds, tag: t, count } = next();
  return (
    TEST_DATA_MARKER + encode(seconds, BASE36, 6) + encode(t, BASE36, 4) + encode(count, BASE36, 3)
  );
}

/** As `uniqueToken`, in lower-case letters only (20) — for a field that refuses digits. */
export function uniqueLetters(): string {
  const { seconds, tag: t, count } = next();
  return (
    TEST_DATA_MARKER +
    encode(seconds, LETTERS, 6) +
    encode(t, LETTERS, 5) +
    encode(count, LETTERS, 3)
  );
}

/** The length of every `uniqueToken`, so a caller can size a field's limit. */
export const UNIQUE_TOKEN_LENGTH = TEST_DATA_MARKER.length + 6 + 4 + 3;

/** The length of every `uniqueLetters` and so of every unique surname: 20, a common name limit. */
export const UNIQUE_LETTERS_LENGTH = TEST_DATA_MARKER.length + 6 + 5 + 3;

/**
 * `prefix` and `unique`, shortening `prefix` (never `unique`) to fit `maxLength`. With no prefix
 * left, the separator goes too: an empty prefix is just the unique part.
 */
function fit(prefix: string, separator: string, unique: string, maxLength?: number): string {
  const join = (p: string): string => (p ? p + separator + unique : unique);
  if (maxLength === undefined || join(prefix).length <= maxLength) return join(prefix);
  if (unique.length > maxLength) {
    throw new RangeError(
      `A unique value needs ${unique.length} characters; the field allows ${maxLength}. ` +
        'Use uniqueDigits for a short numeric field, or record the limit in the plan.',
    );
  }
  const room = maxLength - unique.length - separator.length;
  return join(room > 0 ? prefix.slice(0, room) : '');
}

export interface TextOptions {
  /** The field's limit; the prefix is shortened to fit, never the unique part. */
  maxLength?: number;
  /** Between the prefix and the unique part. Default a space. */
  separator?: string;
}

/** Free text that must be unique: a customer, product or organisation name, a title, a reference. */
export function uniqueText(prefix = 'Test', options: TextOptions = {}): string {
  return fit(prefix, options.separator ?? ' ', uniqueToken(), options.maxLength);
}

export interface EmailOptions {
  /** Default `example.com`. Pass the application's own test domain when it only accepts that. */
  domain?: string;
  /** Before the unique part of the local part, joined by a dot. Default none. */
  prefix?: string;
}

/** An e-mail address no account in the environment has yet. */
export function uniqueEmail(options: EmailOptions = {}): string {
  const domain = options.domain ?? DEFAULT_EMAIL_DOMAIN;
  const local = options.prefix ? `${options.prefix}.${uniqueToken()}` : uniqueToken();
  return `${local}@${domain}`.toLowerCase();
}

/** A user name: starts with a letter, then letters and digits only. */
export function uniqueUsername(prefix = '', maxLength?: number): string {
  return fit(prefix, '', uniqueToken(), maxLength);
}

export interface PersonName {
  firstName: string;
  lastName: string;
  fullName: string;
}

export interface PersonNameOptions {
  /**
   * The surname field's limit. The surname is all unique part (`UNIQUE_LETTERS_LENGTH`), so there is
   * nothing to shorten: a smaller limit is refused rather than truncated into a duplicate.
   */
  maxLength?: number;
}

/** A person's name in letters only, which name fields usually require. The surname is unique. */
export function uniquePersonName(firstName = 'Test', options: PersonNameOptions = {}): PersonName {
  const letters = uniqueLetters();
  const lastName = fit('', '', letters[0].toUpperCase() + letters.slice(1), options.maxLength);
  return { firstName, lastName, fullName: `${firstName} ${lastName}` };
}

let digitCounter = 0;

/**
 * `length` digits, never starting with 0: a phone number, an account number, a numeric id.
 *
 * Within one worker, a three-digit counter of its own keeps the first thousand values apart. Across
 * workers or runs, values differ only by chance, and the chance adds up over a run: every worker's
 * counter starts at 0, so each pair of workers making N calls each has N calls whose counters line
 * up, and each of those clashes with probability 1 / (9 × 10^(length − 4)). At length 6 that is
 * about N / 900 — a likely clash over a few hundred calls (review of #48). At the default 10 it is
 * N / 9,000,000. A per-worker offset would not help: it moves which calls line up, not how many.
 * Use 10 or more for anything several workers create; 6 is for a field only one worker fills.
 */
export function uniqueDigits(length = 10): string {
  if (!Number.isInteger(length) || length < 6) {
    throw new RangeError(`uniqueDigits needs a length of 6 or more; got ${length}.`);
  }
  digitCounter = (digitCounter + 1) % 1000;
  let random = String(randomInt(1, 10));
  while (random.length < length - 3) random += String(randomInt(10));
  return random + String(digitCounter).padStart(3, '0');
}

/** A phone number: `prefix` (such as a country or area code) followed by unique digits. */
export function uniquePhone(prefix = '', digits = 10): string {
  return prefix + uniqueDigits(digits);
}

/** An upper-case reference such as an order number or a customer code: `REF-QAAUTO…`. */
export function uniqueReference(prefix = 'REF', maxLength?: number): string {
  return fit(prefix, '-', uniqueToken().toUpperCase(), maxLength);
}
