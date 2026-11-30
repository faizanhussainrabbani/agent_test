#!/usr/bin/env node
/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 *
 * scripts/validate-expectation-literals.cjs
 * ---------------------------------------------------------------------------
 * Is the text a test expects written into the assertion itself?
 *
 * The rule is old (docs/agent-knowledge/playbooks/validation-messages.md): text the application
 * shows lives in `data/messages.ts`, product data in a `data/factories/` export, and an assertion
 * reads the constant. A literal in the assertion breaks when the client changes a word, hides which
 * expectations a suite has, and cannot be measured by the negative control, which breaks
 * expectations by editing those files.
 *
 * It was followed by instruction alone, and instruction did not hold. Two of eight View Bakery Menu
 * runs (2026-10-19 and 2026-10-20, one per agent dispatch mode) wrote every expected name and price
 * into the spec — `verifyCategoryListed('Brownies / Cupcakes')` — and the reviewer approved both,
 * though its own checklist calls this a Must fix. A script does not forget a rule. Run inside
 * `npm run validate`, a finding goes to the validation-fixer before review, which moves the value
 * into a constant without changing it.
 *
 * WHAT IS FLAGGED: a string literal (or a template with no `${}`) passed as
 *   - an argument to a page-object intent method named verify* / assert* / expect*
 *     — `page.verifyTitle('Menu')`
 *   - an argument to a Playwright text matcher — `toHaveText`, `toContainText`, `toHaveValue`,
 *     `toHaveTitle`, `toHaveAccessibleName`, `toHaveAccessibleDescription` — or the value of
 *     `toHaveAttribute` for an attribute that holds text (`aria-label`, `title`, `alt`,
 *     `placeholder`, `value`, `href`, `src`...). `toHaveAttribute('aria-expanded', 'true')` or
 *     `('type', 'password')` is state, not text, and is not flagged (review of PR #6).
 *   - WARNED, not failed: the text a locator finds by — `getByText` and BasePage's `byText`, and the
 *     `hasText` / `hasNotText` option of any call. The playbook makes label and brand copy a
 *     judgement (LL-012), so the reviewer sees it and decides; a failure would decide for it. A
 *     role's accessible `name` — `byRole('link', { name: 'About' })` — is not reported at all.
 * in specs (tests/e2e) and page objects (tests/pages). Inside an
 * expectation argument, every element of an array and every value of an object counts.
 * NOT CAUGHT, knowingly: a literal hoisted into a spec-local `const` (following it needs data flow
 * this script does not do), a regular expression, and the generic matchers (`toBe`, `toEqual`,
 * `toContain`) — tried, they flagged 106 values in the platform's own self-tests, which compare
 * internal state, not text a person reads. The reviewer's checklist still names all three.
 * A constant, a parameter or a template with `${}` is not a literal.
 *
 * SCOPE. A client workspace already holds other features, written before this rule and merged.
 * Failing on their literals would fail every later feature's run and send the fixer to rewrite other
 * features' merged files into this feature's pull request (review of PR #6). So the orchestrator
 * says what is this feature's to answer for, one path per line:
 *   - `EXPECTATION_LITERALS_SHIPS` — every file here the feature's pull request carries, the shared
 *     page objects it imports included. An expected value in one fails unless the workspace's
 *     baseline (`EXPECTATION_LITERALS_BASE`, a commit of these folders taken the first time the lint
 *     ran under the orchestrator — orchestrator/validate_sweep._baseline) already held it. Whoever
 *     added it — this run, or an earlier job that failed and left it behind — it would reach the
 *     client (third re-review). Compared by call and text, not by line, so a Prettier rewrap, a
 *     line-ending change or a moved line is not "new" (review).
 *   - `EXPECTATION_LITERALS_SCOPE` — files checked in full: the feature's own specs and the page
 *     objects named after it, so a feature's own files cannot keep an old literal.
 * Any other finding is reported as a note. A baseline that cannot be read fails closed: every
 * shipped file is checked in full. Without any of the three (the platform repository, CI, a person at
 * a terminal) every finding fails, as before. The mode is printed first and last on every run.
 *
 * NOT FLAGGED: titles and Allure metadata (`test('…')`, `step('…')`, `story('…')`), a role
 * (`getByRole('heading')`), and an empty string. A deliberate exception carries
 * `// expectation-literal: <why>` on the same line, or on a line of its own just above (Prettier may
 * wrap a call) — not at the end of the line above, where it belongs to that line's code.
 *
 * Exit codes: 0 — nothing in scope fails.  1 — at least one failing finding in scope.  2 — could not run.
 */

'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { ROOT, listFilesRecursive } = require('./lib.cjs');

let ts;
try {
  ts = require('typescript');
} catch {
  // Outside the `[expectation-literals] ` prefix, which the orchestrator's classifier skips: this is
  // the environment failing, not a finding for the fixer (review).
  console.error(
    'expectation-literals could not run: typescript is not installed — run npm install',
  );
  process.exit(2);
}

// Specs and page objects: the folders the tests and their page objects live in.
const DIRS = ['tests/e2e', 'tests/pages'];
const INTENT_METHOD = /^(verify|assert|expect)[A-Z0-9_]/;
const TEXT_MATCHERS = new Set([
  'toHaveText',
  'toContainText',
  'toHaveValue',
  'toHaveTitle',
  'toHaveAccessibleName',
  'toHaveAccessibleDescription',
]);
const LOCATOR_TEXT = new Set(['getByText', 'byText']); // byText: BasePage's wrapper
const LOCATOR_OPTIONS = new Set(['hasText', 'hasNotText']);
/** Attributes whose value is text a person reads, or an address a test expects. */
const TEXT_ATTRIBUTES = new Set([
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'aria-placeholder',
  'aria-roledescription',
  'title',
  'alt',
  'placeholder',
  'value',
  'content',
  'label',
  'href',
  'src',
]);
/** Set by the orchestrator: files checked in full, one per line. */
const SCOPE_ENV = 'EXPECTATION_LITERALS_SCOPE';
/** Set by the orchestrator: the files the feature's pull request carries, checked against the baseline. */
const SHIPS_ENV = 'EXPECTATION_LITERALS_SHIPS';
/** Set by the orchestrator: the workspace's baseline commit. */
const BASE_ENV = 'EXPECTATION_LITERALS_BASE';
/** Notes printed before the rest are counted, so the failures and the summary survive a cut log. */
const NOTE_LIMIT = 25;
const OPT_OUT = /\/\/\s*expectation-literal:\s*(\S.*)$/;

/** The literal text of a node that is a string literal or a template with no substitutions. */
function literalText(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

/**
 * The values inside an expectation argument: the argument itself, or every element of an array and
 * every property value of an object, at any depth — `toHaveText(['Brownies', 'Cupcakes'])` and
 * `verifyProduct({ name: 'Fudge' })` hold literals as surely as a bare string (re-review of PR #6).
 */
function expectationValues(node) {
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap(expectationValues);
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.flatMap((p) =>
      ts.isPropertyAssignment(p) ? expectationValues(p.initializer) : [],
    );
  }
  return [node];
}

/** Every literal expectation in one file, as { line, call, text, severity: 'fail' | 'warn' }. */
function findingsIn(file, source = fs.readFileSync(file, 'utf8')) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lines = source.split('\n');
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const name = node.expression.name.text;
      const args = []; // [node, severity]
      if (INTENT_METHOD.test(name) || TEXT_MATCHERS.has(name)) {
        for (const a of node.arguments.flatMap(expectationValues)) args.push([a, 'fail']);
      } else if (name === 'toHaveAttribute') {
        // The attribute name is not text; its value is, when the attribute holds text. A name that
        // is not a literal cannot be judged, so its value is checked.
        const attribute = node.arguments[0] ? literalText(node.arguments[0]) : null;
        if (attribute === null || TEXT_ATTRIBUTES.has(attribute.toLowerCase())) {
          for (const a of node.arguments.slice(1)) args.push([a, 'fail']);
        }
      } else if (LOCATOR_TEXT.has(name) && node.arguments[0]) {
        args.push([node.arguments[0], 'warn']);
      }
      for (const arg of node.arguments) {
        if (!ts.isObjectLiteralExpression(arg)) continue;
        for (const prop of arg.properties) {
          // `.text`, not `getText`: a quoted key ('hasText') keeps its quotes in the source text.
          const key = ts.isPropertyAssignment(prop) && 'text' in prop.name ? prop.name.text : null;
          if (key !== null && LOCATOR_OPTIONS.has(key)) {
            args.push([prop.initializer, 'warn']);
          }
        }
      }
      for (const [arg, severity] of args) {
        const text = literalText(arg);
        if (text === null || text.trim() === '') continue;
        const line = sf.getLineAndCharacterOfPosition(arg.getStart(sf)).line;
        // An opt-out is honoured but REPORTED, with its reason: an author could otherwise silence the
        // rule with one comment, and the reviewer would never see it (re-review of PR #6).
        // The line above counts only as a comment of its own: at the end of a code line, the comment
        // excuses that line's literal, not the next line's (re-review).
        const above = lines[line - 1] || '';
        const optOut = [lines[line] || '', /^\s*\/\//.test(above) ? above : '']
          .map((l) => l.match(OPT_OUT))
          .find(Boolean);
        const reason = optOut ? optOut[1].trim() : undefined;
        found.push({
          line: line + 1,
          call: name,
          text,
          severity: optOut ? 'opted-out' : severity,
          reason,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/**
 * Findings split into what fails and what is only reported. `scope` (files checked in full) and
 * `ships` (files checked against the baseline) are Sets, or null when not given; `isNew(f)` says
 * whether a finding in a shipped file is one the baseline did not hold. With `scope` and `ships`
 * both null every 'fail' finding fails.
 */
function scopeFindings(findings, scope = null, ships = null, isNew = () => true) {
  const own = (f) =>
    (scope === null && ships === null) ||
    (scope !== null && scope.has(f.file)) ||
    (ships !== null && ships.has(f.file) && isNew(f));
  return {
    failing: findings.filter((f) => f.severity === 'fail' && own(f)),
    elsewhere: findings.filter((f) => f.severity === 'fail' && !own(f)),
    warnings: findings.filter((f) => f.severity === 'warn'),
    optedOut: findings.filter((f) => f.severity === 'opted-out' && own(f)),
  };
}

/** A list of files named in the environment, or null when there is none. */
function scopeFromEnv(value = process.env[SCOPE_ENV]) {
  const files = (value || '')
    .split(/\r?\n/)
    .map((f) => f.trim().replace(/\\/g, '/'))
    .filter(Boolean);
  return files.length ? new Set(files) : null;
}

/**
 * The expected values in one file (`current`) that the same file's baseline text (`before`, or null
 * when the baseline had no such file) did not hold — failing ones and opted-out ones, so a new
 * opt-out in a shipped file is reported for the reviewer like one in the feature's own (review). By
 * call and text, not by line: a Prettier rewrap, a line-ending change or a moved line is not new
 * (review); one more of the same value is.
 */
function newFindings(current, before) {
  // The severity is part of the key: an opted-out value in the baseline must not excuse a new plain
  // one of the same text, nor an old plain one a new opt-out (review).
  const key = (f) => `${f.severity}\u0000${f.call}\u0000${f.text}`;
  const counted = (f) => f.severity === 'fail' || f.severity === 'opted-out';
  const left = new Map();
  for (const f of before === null ? [] : findingsIn('baseline.ts', before)) {
    if (counted(f)) left.set(key(f), (left.get(key(f)) || 0) + 1);
  }
  const fresh = new Set();
  for (const f of [...current].sort((a, b) => a.line - b.line)) {
    if (!counted(f)) continue;
    const n = left.get(key(f)) || 0;
    if (n > 0) left.set(key(f), n - 1);
    else fresh.add(f);
  }
  return fresh;
}

/**
 * A reader of the baseline commit's files: `read(rel)` gives a file's text, or null when the
 * baseline has no such file. Throws when git cannot read the baseline at all. Bounded in time.
 */
function baselineReader(base, root = ROOT) {
  const git = (args) => {
    const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 60_000,
    });
    if (r.status !== 0) {
      throw new Error(
        `git ${args[0]}: ${String(r.stderr || r.error || 'timed out')
          .trim()
          .slice(0, 200)}`,
      );
    }
    return r.stdout;
  };
  git(['cat-file', '-e', `${base}^{commit}`]);
  const present = new Set(
    git(['ls-tree', '-r', '-z', '--name-only', base]).split('\0').filter(Boolean),
  );
  return (rel) => (present.has(rel) ? git(['cat-file', 'blob', `${base}:${rel}`]) : null);
}

module.exports = {
  findingsIn,
  scopeFindings,
  scopeFromEnv,
  newFindings,
  baselineReader,
  SCOPE_ENV,
  SHIPS_ENV,
  BASE_ENV,
  DIRS,
};

if (require.main !== module) return;

// Anything that throws below — a file deleted between listing and reading, say — is "could not run"
// (exit 2), never Node's default 1, which means a literal was found: the publish gate then told the
// user to press Run Test and the fixer was sent at a stack trace (re-review).
process.on('uncaughtException', (err) => {
  // Not under the `[expectation-literals] ` prefix: the orchestrator's classifier drops those lines
  // as quoting application text, and this one must read as the environment failing (review).
  console.error(`expectation-literals could not run: ${err && err.stack ? err.stack : err}`);
  process.exit(2);
});

const files = DIRS.flatMap((dir) => listFilesRecursive(path.join(ROOT, dir), '.ts'));
const findings = files.flatMap((file) =>
  findingsIn(file).map((f) => ({ ...f, file: path.relative(ROOT, file).replace(/\\/g, '/') })),
);

let scope = scopeFromEnv();
const ships = scopeFromEnv(process.env[SHIPS_ENV] ?? ''); // not undefined: that would mean SCOPE's default
const base = (process.env[BASE_ENV] || '').trim();
let isNew = () => true; // fails closed: without a readable baseline, a shipped file is checked in full
let baseUnreadable = null;
if (ships) {
  try {
    if (!base) throw new Error('the orchestrator could not take one');
    const read = baselineReader(base);
    const fresh = new Set();
    for (const rel of ships) {
      const current = findings.filter((f) => f.file === rel);
      if (current.length) for (const f of newFindings(current, read(rel))) fresh.add(f);
    }
    isNew = (f) => fresh.has(f);
  } catch (err) {
    baseUnreadable = err.message;
  }
}
const scanned = new Set(files.map((file) => path.relative(ROOT, file).replace(/\\/g, '/')));
if (scope && !ships && ![...scope].some((f) => scanned.has(f))) {
  // A scope naming none of the files this checks is a wrong scope, not a feature with nothing to say:
  // honoured on its own, it would report every literal as "another feature's" and pass (re-review).
  console.log(
    `[expectation-literals] note — the scope names none of the ${files.length} file(s) checked; checking every file.`,
  );
  scope = null;
}
const scopeLine =
  scope === null && ships === null
    ? 'unscoped — every finding fails'
    : [
        `${scope ? scope.size : 0} file(s) of this feature checked in full`,
        ships === null
          ? null
          : baseUnreadable === null
            ? `${ships.size} file(s) it ships checked for expected text added since the baseline ${base.slice(0, 10)}`
            : `${ships.size} file(s) it ships checked in full, because the baseline cannot be read (${baseUnreadable})`,
      ]
        .filter(Boolean)
        .join('; ');
// First and last, on every run, failing or not, so the run log says which rule applied (re-review).
console.log(`[expectation-literals] scope: ${scopeLine}.`);
const { failing, elsewhere, warnings, optedOut } = scopeFindings(findings, scope, ships, isNew);
const show = (f) => {
  const shown = f.text.length > 60 ? `${f.text.slice(0, 57)}…` : f.text;
  return `${f.file}:${f.line} — ${f.call}(${JSON.stringify(shown)})`;
};
const notes = [
  ...optedOut.map(
    (f) =>
      `opted out, for the reviewer to accept or reject: ${show(f)} — ${JSON.stringify(f.reason)}`,
  ),
  ...elsewhere.map(
    (f) =>
      `already there before the rule, or in a file this feature does not ship — not its to fix: ${show(f)}`,
  ),
  ...warnings.map((f) => `text in a locator, a judgement (LL-012): ${show(f)}`),
];
// Capped: 120 notes once pushed the failures and the summary out of the fixer's cut (review).
for (const note of notes.slice(0, NOTE_LIMIT)) console.log(`[expectation-literals] note — ${note}`);
if (notes.length > NOTE_LIMIT) {
  console.log(
    `[expectation-literals] note — and ${notes.length - NOTE_LIMIT} more note(s), not listed.`,
  );
}
if (failing.length === 0) {
  console.log(
    `[expectation-literals] OK — ${files.length} file(s); no expected text written into an assertion that this feature answers for (scope: ${scopeLine}).`,
  );
  process.exit(0);
}

console.error(
  `\n[expectation-literals] FAIL — ${failing.length} expected value(s) written into the assertion:\n`,
);
for (const f of failing) console.error(`  ✗ ${show(f)}`);
console.error(
  '\nMove each value into a constant and pass the constant instead — the value itself unchanged:\n' +
    '  - text the application shows → data/messages.ts (MESSAGES.<GROUP>.<KEY>)\n' +
    '  - product or record data     → an export of data/factories/<feature>-factory.ts\n' +
    'See README.md. A deliberate exception carries\n' +
    '`// expectation-literal: <why>` on the same line, or on a line of its own above.\n' +
    `[expectation-literals] ${failing.length} to fix (scope: ${scopeLine}).\n`,
);
process.exit(1);
