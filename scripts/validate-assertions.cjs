#!/usr/bin/env node
/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 *
 * scripts/validate-assertions.cjs
 * ---------------------------------------------------------------------------
 * Does this test assert anything that could fail? (IR-062 / CM-§5)
 *
 * A generated spec that navigates, screenshots, records Allure steps and asserts nothing passes.
 * It passes today, it passes when the feature breaks, and it passes when the page is a 404. Every
 * signal the platform produces about it — green suite, Allure report, coverage register — says the
 * scenario is covered. This is the failure mode that makes the rest of the evidence worthless, and
 * nothing looked for it.
 *
 * FOLLOWING THE CHAIN, NOT GREPPING FOR `expect`
 * ----------------------------------------------
 * In this framework a spec almost never calls `expect` itself. Assertions live in page objects, and
 * the spec calls `await somePage.verifyThingVisible()`. So a check that grepped a spec for `expect`
 * would fail every correct spec in the repo and pass the one hollow page object that matters.
 *
 * Instead: index every page-object method and whether its body contains a real assertion, then ask
 * of each `test()` block whether anything it calls reaches one.
 *
 * THE THREE FINDINGS
 * ------------------
 *   1. A test that reaches no assertion at all. It can only fail on a thrown error — a timeout, a
 *      missing selector — which means it tests that the page loads, not that it is correct.
 *
 *   2. A `verify*` / `assert*` / `expect*` method with no assertion in its body. Worse than the
 *      first, because the spec calling it LOOKS asserted and reads as asserted in review. The name
 *      is a claim, and this is the only check that can catch the claim being false.
 *
 *   3. A tautology — `expect(true).toBe(true)` and its family. An assertion that cannot fail is
 *      indistinguishable from no assertion except that it defeats checks 1 and 2.
 *
 * WHAT IT DOES NOT CLAIM
 * ----------------------
 * That the assertions are GOOD. `expect(x).toBeDefined()` on something always defined passes this
 * and proves little; catching that needs mutation testing, which is IR-060 and a different kind of
 * work. This draws the floor: something in this test can fail for a reason other than the page
 * being on fire.
 *
 * Exit codes: 0 — every test reaches an assertion.  1 — at least one does not.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { ROOT, listFilesRecursive, blockAt } = require('./lib.cjs');

const E2E_DIR = path.join(ROOT, 'tests', 'e2e');
//: Page objects and `BasePage` (tests/pages/base.page.ts) live together, so a method that delegates
//: to a helper one level up is indexed with it.
const POM_DIRS = [path.join(ROOT, 'tests', 'pages')];

/**
 * A real assertion: Playwright's `expect`, a Node assert, or a deliberately constructed error.
 *
 * The third is a check like the others — `if (!ok) throw new Error('…')` fails the test when the
 * page is wrong — and it is also how a page object says honestly that something could not be
 * confirmed on the live app. Reported as "asserts nothing", a `verify*` method doing exactly that
 * failed a run on 2026-10-15 after the reviewer had asked for it: the gate exists to catch a check
 * that cannot fail, and a method that always throws is the opposite. A bare rethrow (`throw e`)
 * constructs nothing and still does not count.
 */
const ASSERTION = /\b(?:expect|assert)\s*(?:\.|\()|\bthrow\s+new\s+\w*Error\s*\(/;

/** Assertions that cannot fail. Deliberately narrow — a false positive here blocks a commit. */
const TAUTOLOGIES = [
  /expect\s*\(\s*true\s*\)\s*\.\s*(?:toBe|toEqual)\s*\(\s*true\s*\)/,
  /expect\s*\(\s*false\s*\)\s*\.\s*(?:toBe|toEqual)\s*\(\s*false\s*\)/,
  /expect\s*\(\s*1\s*\)\s*\.\s*(?:toBe|toEqual)\s*\(\s*1\s*\)/,
  /assert\s*\.\s*ok\s*\(\s*true\s*\)/,
];

/** Methods whose NAME is a claim that something was checked. */
const CLAIMS_TO_ASSERT = /^(?:verify|assert|expect|check|should)[A-Z_]/;

/**
 * Where a method's BODY starts, given the index just past the `(` that opens its parameter list.
 * Returns -1 for a signature with no body (an overload or an abstract member).
 *
 * `blockAt` alone takes the first `{` after the method name, and a method signature can contain
 * braces that are not its body:
 *
 *     async verifyUpperHierarchyFiltersDisplayed(
 *       expected: { filter: string; mandatory: boolean }[],   // <- the first `{`
 *     ): Promise<void> {                                      // <- the body
 *
 * The gate read the parameter's type literal as the body, found no `expect(` in it, and reported a
 * method that DID assert as "asserts nothing". A validation-fixer then spent two attempts on a
 * correct page object, and the only way it found to satisfy the gate was to move the type into an
 * interface — a workaround for this file that left the same false failure waiting for the next
 * method with an inline object type. Return types have the same shape
 * (`: Promise<{ total: number }> {`), so they are walked too.
 *
 * Two steps. Match the parameter list's parentheses, which takes in any braces inside it — default
 * values and inline types alike. Then walk the return type to the first `{` that is not itself a
 * type: one at generic depth zero that does not directly follow `:`, `|`, `&`, `,`, `(`, `<` or `=`,
 * which is where a type literal would start. `foo() {`, `: Promise<void> {`, `: Locator {`,
 * `: string[] {` and `: { a: string } {` all resolve to the body.
 */
function methodBodyAt(source, afterOpenParen) {
  const skipString = (i) => {
    const quote = source[i];
    let j = i + 1;
    while (j < source.length && source[j] !== quote) {
      if (source[j] === '\\') j += 1;
      j += 1;
    }
    return j + 1;
  };
  let i = afterOpenParen;
  let parens = 1;
  while (i < source.length && parens > 0) {
    const ch = source[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipString(i);
      continue;
    }
    if (ch === '(') parens += 1;
    else if (ch === ')') parens -= 1;
    i += 1;
  }
  let angle = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '<') angle += 1;
    else if (ch === '>' && source[i - 1] !== '=') angle -= 1;
    else if (ch === ';' && angle === 0) return -1;
    else if (ch === '{' && angle === 0) {
      const prev = source.slice(0, i).trimEnd().slice(-1);
      if (!':|&,(<='.includes(prev)) return i;
      const literal = blockAt(source, i);
      if (!literal) return -1;
      i = literal.end + 1;
      continue;
    }
    i += 1;
  }
  return -1;
}

/** Every method in a page object, and whether its body asserts. */
function indexPageObjects() {
  const asserts = new Map();
  const claims = [];
  const files = POM_DIRS.flatMap((dir) => listFilesRecursive(dir, '.ts'));
  for (const file of files) {
    if (file.endsWith('.test.ts')) continue;
    const source = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const method = /^\s{2}(?:public\s+|private\s+|protected\s+)?(?:async\s+)?([A-Za-z_]\w*)\s*\(/gm;
    let m;
    while ((m = method.exec(source)) !== null) {
      const name = m[1];
      if (name === 'constructor' || name === 'if' || name === 'for' || name === 'while') continue;
      const bodyAt = methodBodyAt(source, m.index + m[0].length);
      if (bodyAt < 0) continue;
      const block = blockAt(source, bodyAt);
      if (!block) continue;
      const doesAssert = ASSERTION.test(block.body);
      // A method that asserts anywhere counts; several page objects may define the same name and
      // any of them reaching an assertion is enough for a spec that calls it.
      asserts.set(name, (asserts.get(name) ?? false) || doesAssert);
      if (CLAIMS_TO_ASSERT.test(name) && !doesAssert) {
        claims.push({ file: rel, name, line: source.slice(0, m.index).split('\n').length });
      }
    }
  }
  // A method that only DELEGATES still asserts, if what it delegates to does. Resolved by repeated
  // passes rather than a call graph: the chains here are one or two links long, so iterating until
  // nothing changes is both simpler and impossible to get wrong on a cycle.
  const calls = new Map();
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const method = /^\s{2}(?:public\s+|private\s+|protected\s+)?(?:async\s+)?([A-Za-z_]\w*)\s*\(/gm;
    let m;
    while ((m = method.exec(source)) !== null) {
      const bodyAt = methodBodyAt(source, m.index + m[0].length);
      if (bodyAt < 0) continue;
      const block = blockAt(source, bodyAt);
      if (!block) continue;
      const called = [...block.body.matchAll(/\.\s*([A-Za-z_]\w*)\s*\(/g)].map((c) => c[1]);
      calls.set(m[1], [...(calls.get(m[1]) ?? []), ...called]);
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [name, called] of calls) {
      if (asserts.get(name)) continue;
      if (called.some((c) => asserts.get(c))) {
        asserts.set(name, true);
        changed = true;
      }
    }
  }

  return { asserts, claims: claims.filter((c) => !asserts.get(c.name)) };
}

const { asserts, claims } = indexPageObjects();
const findings = [];

// 2. A method whose name promises a check and whose body performs none.
for (const claim of claims) {
  findings.push({
    file: claim.file,
    line: claim.line,
    what: `${claim.name}() asserts nothing`,
    why:
      'its name claims a check was made, so every spec that calls it reads as asserted — in the ' +
      'file, in review, and in the Allure report. A name is not a check.',
  });
}

// 1 and 3. Every test block must reach something that can fail.
for (const file of listFilesRecursive(E2E_DIR, '.ts')) {
  if (!file.endsWith('.spec.ts')) continue;
  const source = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const testRe = /\btest\s*\(\s*(['"`])([\s\S]*?)\1\s*,/g;
  let t;
  while ((t = testRe.exec(source)) !== null) {
    const title = t[2].replace(/\s+/g, ' ').trim();
    const line = source.slice(0, t.index).split('\n').length;
    // The body starts after the ARROW, not after the comma. `test('x', async ({ page }) => {` puts
    // a destructuring brace in between, and taking the first `{` after the comma matched THAT —
    // a two-word block with no calls in it, so every correct spec in the repo reported as
    // asserting nothing. Found by disbelieving the gate's first run rather than by reading it.
    const arrow = source.indexOf('=>', t.index + t[0].length);
    if (arrow < 0) continue;
    const block = blockAt(source, arrow + 2);
    if (!block) continue;

    for (const tautology of TAUTOLOGIES) {
      if (tautology.test(block.body)) {
        findings.push({
          file: rel,
          line,
          what: `"${title}" contains an assertion that cannot fail`,
          why: 'a tautology passes in every universe, and it defeats every other check here',
        });
      }
    }

    if (ASSERTION.test(block.body)) continue;
    const called = [...block.body.matchAll(/\.\s*([A-Za-z_]\w*)\s*\(/g)].map((c) => c[1]);
    if (called.some((name) => asserts.get(name))) continue;

    findings.push({
      file: rel,
      line,
      what: `"${title}" reaches no assertion`,
      why:
        'nothing it calls can fail except by throwing — a timeout or a missing selector. It tests ' +
        'that the page loads, not that it is correct, and it will stay green when the feature breaks.',
    });
  }
}

if (findings.length > 0) {
  console.error(
    `\n[assertions] FAIL — ${findings.length} test(s) prove less than they appear to:\n`,
  );
  for (const f of findings) {
    console.error(`  ✗ ${f.file}:${f.line}  ${f.what}`);
    console.error(`      ${f.why}`);
  }
  console.error(
    '\nA suite that cannot fail is worse than no suite: it reports coverage it does not have, and\n' +
      'every downstream signal — the board, Allure, the coverage register — repeats the claim.\n',
  );
  process.exit(1);
}

console.log(
  `[assertions] OK — every test reaches an assertion, and every verify* method makes one ` +
    `(${asserts.size} page-object method(s) indexed).`,
);
