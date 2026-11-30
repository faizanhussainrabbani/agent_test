#!/usr/bin/env node
/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 *
 * scripts/negative-control.cjs
 * ---------------------------------------------------------------------------
 * Prove a generated test FAILS when the behaviour it covers is broken (IR-060 / CM-§5).
 *
 * A green suite proves the suite ran. It does not prove the suite would have gone red had the
 * application been wrong, and those are different claims — the second is the one a customer is
 * actually buying. IR-062 draws the floor statically (something in this test can fail); this
 * answers the question that only running can answer: does it fail for the RIGHT reason?
 *
 * WHAT IS MUTATED, AND WHY NOT THE APPLICATION
 * -------------------------------------------
 * Classical mutation testing perturbs the code under test. We cannot: the code under test is a
 * customer's deployed web application, which we do not own, must not modify, and often cannot even
 * reach the source of.
 *
 * What we DO own is the expectation. Every assertion in this framework compares the page against a
 * constant in `data/messages.ts` — `MESSAGES.SHOP.BRAND_NAME` and so on — or, for product
 * data, a value exported by a test-data factory in `data/factories/` (the test-data-cleanup
 * playbook's place for it). So each value is replaced, one at a time, with a sentinel that cannot
 * appear on any page, and the suite is re-run. A correct assertion goes red. An assertion that
 * survives is not checking what its name says it checks, and that is exactly the test that would
 * stay green through a real regression.
 *
 * A factory value is named `factories/<file>#<EXPORT>.<key>` in the output, a message by its dotted
 * path alone.
 *
 * This is a NEGATIVE CONTROL in the laboratory sense: the experiment that must fail. A suite that
 * cannot be made to fail on demand is not evidence of anything.
 *
 * WHY THIS IS NOT A LINT GATE
 * ---------------------------
 * It runs the real Playwright suite against the live application, once per surviving constant. That
 * costs minutes and needs the target reachable, so putting it in `npm run validate` would make
 * every commit depend on somebody else's website being up. It is a deliberate command, run when a
 * feature is delivered or when a suite's credibility is in question.
 *
 * Usage:  npm run mutate -- <spec-path> [--limit N] [--focused] [--batched]
 *         npm run mutate -- --repair-only   (undo an interrupted run, then stop)
 *
 * --focused (opt-in; the agnostic engine's mutation check): each mutation run stops at its first
 * failing test (`--max-failures=1`) and runs only the tests that reach the broken value
 * (`testsReaching`, by `<spec>:<line>`). A value no single test can be shown to reach runs the
 * whole spec. The baseline is always the full spec. Without the flag nothing changes.
 *
 * --batched (opt-in, implies --focused): values are broken several at a time, in rounds where no
 * test reaches two of them (`roundsOf`), and each round runs once — every test it reaches, no
 * --max-failures, up to BATCH_WORKERS in parallel. The JSON report then names each value's verdict
 * (`verdictsOf`): a failed test that reaches it, caught; all passed, survived; any missing, no
 * verdict. A round of one value runs exactly as --focused does.
 * Exit:  0 — every mutation was caught.  1 — at least one survived, or the spec reaches no
 *             expectation, or none it reaches could be broken.  2 — could not run.
 *         3 — the suite does not pass unmutated, so nothing can be measured.
 *         4 — incomplete: some expectations got no verdict (killed, timed out).
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { ROOT, listFilesRecursive } = require('./lib.cjs');

const MESSAGES_FILE = path.join(ROOT, 'data', 'messages.ts');
// `data/factories/` is the standard (the `@data` alias); `tests/data/factories/` is where the
// framework's own factory lives, and an author that imports by relative path from
// `tests/e2e/<theme>/` lands there. Both are read, so a factory in either is measured — one run
// put its factory in the second and 21 of 22 values went unmeasured (2026-10-20).
const FACTORY_DIRS = [
  path.join(ROOT, 'data', 'factories'),
  path.join(ROOT, 'tests', 'data', 'factories'),
];
/** The factory file of that name, in the first folder that has it (the standard one if neither). */
const factoryFile = (name) =>
  FACTORY_DIRS.map((dir) => path.join(dir, `${name}.ts`)).find((file) => fs.existsSync(file)) ??
  path.join(FACTORY_DIRS[0], `${name}.ts`);
const FACTORY_LABEL = /^factories\/(.+)#(.+)$/;
//: Chosen to be impossible on any real page: no product, heading or label will contain it.
const SENTINEL = 'zzz-negative-control-must-not-match-zzz';

const escapeRe = (s) => s.replace(/[$]/g, '\\$');
// A name used as itself — not `obj.name`, but `...name` is (review, 2026-10-20: a spread,
// `{ ...SEED_ORG }` or `{ ...buildOrg() }`, the usual way to compose test data, was invisible).
const NOT_PROPERTY = /(?<![\w$]|(?<!\.\.)\.)/.source;

/**
 * Every string value in messages.ts, as its dotted path: `SHOP.BRAND_NAME`, and for a
 * nested group `SHOP.MENU_PRODUCTS.FUDGE_BROWNIE.PRICE`.
 */
function leafPaths(source) {
  const leaves = [];
  const stack = [];
  let started = false;
  for (const line of source.split('\n')) {
    if (!started) {
      started = /\bMESSAGES\s*=\s*\{/.test(line);
      continue;
    }
    const open = line.match(/^\s*([A-Za-z0-9_]+)\s*:\s*\{\s*$/);
    const leaf = line.match(/^\s*([A-Za-z0-9_]+)\s*:\s*['"`]/);
    if (open) stack.push(open[1]);
    else if (leaf) leaves.push([...stack, leaf[1]].join('.'));
    else if (/^\s*\}/.test(line)) {
      if (stack.length === 0) break;
      stack.pop();
    }
  }
  return leaves;
}

/**
 * The `export const` declarations of a factory, at its top level and outside comments and strings,
 * as [{ name, at }] — `at` is where the value starts. Walked as code, not line by line: a one-line
 * object, a value Prettier wrapped onto the next line, or an array of objects inside an export each
 * broke a line reader, and silently — the values after them were never listed (review, 2026-10-20).
 */
function exportsOf(source) {
  const found = [];
  const declaration = /export\s+const\s+(?!enum\b)([A-Za-z_$][\w$]*)(?![\w$])\s*/y;
  let depth = 0;
  for (let i = 0; i < source.length; i++) {
    const skip = skipNonCode(source, i);
    if (skip >= 0) {
      i = skip;
      continue;
    }
    const c = source[i];
    if (c === '{' || c === '[' || c === '(') depth++;
    else if (c === '}' || c === ']' || c === ')') depth--;
    else if (depth === 0 && c === 'e' && !/[\w$]/.test(source[i - 1] ?? '')) {
      declaration.lastIndex = i;
      const m = declaration.exec(source);
      const at = m ? initialiserAt(source, i + m[0].length) : -1;
      if (at >= 0) {
        found.push({ name: m[1], at });
        i = at - 1;
      }
    }
  }
  return found;
}

/**
 * Where the value of a declaration starts, from just after its name: past a type annotation, which
 * may hold `;` (`{ name: string; price: string }`), `=>` (`() => void`) and brackets of its own — a
 * first `=` regex stopped inside one and lost the export, or every export after it (review,
 * 2026-10-20). -1 when there is no initialiser.
 */
function initialiserAt(source, from) {
  let depth = 0;
  for (let i = from; i < source.length; i++) {
    const skip = skipNonCode(source, i);
    if (skip >= 0) {
      i = skip;
      continue;
    }
    const c = source[i];
    if (c === '{' || c === '[' || c === '(') depth++;
    else if (c === '}' || c === ']' || c === ')') depth--;
    else if (depth === 0 && c === ';') return -1;
    else if (depth === 0 && c === '=' && source[i + 1] !== '>' && source[i + 1] !== '=') {
      let at = i + 1;
      while (/\s/.test(source[at] ?? '')) at++;
      return at;
    }
  }
  return -1;
}

/**
 * Every string value a factory file exports: `MENU_CATEGORY_BREADS` for an exported string, and
 * `PRODUCT_FUDGE.name` (or deeper) for a value inside an exported object. A value that is not a
 * string literal — a number, an array, a function, `MESSAGES.X` — is not listed, so a spec that
 * reads one is reported as "not locatable" rather than mutated.
 */
function factoryLeaves(source) {
  const leaves = [];
  for (const { name, at } of exportsOf(source)) {
    if (/['"`]/.test(source[at])) leaves.push(name);
    else if (source[at] === '{') objectLeaves(source, at, name, leaves);
  }
  return leaves;
}

/** The string values directly (and, through nested objects, indirectly) inside the `{` at `open`. */
function objectLeaves(source, open, prefix, leaves) {
  const close = closingBrace(source, open, source.length);
  if (close < 0) return;
  let depth = 0;
  for (let i = open; i < close; i++) {
    const skip = skipNonCode(source, i);
    if (skip >= 0) {
      i = skip;
      continue;
    }
    const c = source[i];
    if (c === '{' || c === '[' || c === '(') depth++;
    else if (c === '}' || c === ']' || c === ')') depth--;
    else if (depth === 1 && /[A-Za-z_$]/.test(c) && !/[\w$]/.test(source[i - 1])) {
      const key = /^([A-Za-z_$][\w$]*)\s*:\s*/.exec(source.slice(i, i + 200));
      if (!key) continue;
      const value = i + key[0].length;
      if (/['"`]/.test(source[value])) leaves.push(`${prefix}.${key[1]}`);
      else if (source[value] === '{') objectLeaves(source, value, `${prefix}.${key[1]}`, leaves);
      i = value - 1;
    }
  }
}

/**
 * Names a factory exports that are not values a test can expect: types, and builders — functions,
 * whose results are data a test feeds in (the test-data-cleanup playbook's `build*`). Counted as a
 * reference, a spec calling only `buildOrgName()` passed the "reaches nothing" gate and printed OK
 * with nothing measured (review, 2026-10-20).
 */
function nonValueExportsOf(source) {
  const names = new Set(
    [
      ...source.matchAll(
        /\bexport\s+(?:interface|type|class|(?:async\s+)?function\*?)\s+([A-Za-z_$][\w$]*)/g,
      ),
    ].map((m) => m[1]),
  );
  for (const { name, at } of exportsOf(source)) {
    if (/^(?:async\b|function\b|\(|[A-Za-z_$][\w$]*\s*=>)/.test(source.slice(at, at + 200))) {
      names.add(name);
    }
  }
  return names;
}

/**
 * Every top-level declaration of a file, exported or not, as [{ name, start, exported, fn }] —
 * `fn` when it is a function or a const holding one. A non-exported helper is a declaration too:
 * `buildOrg` reading a sentinel through `function base()` was missed when bodies ran from one
 * `export` to the next (review, 2026-10-20).
 */
function declarationsOf(source) {
  const found = [];
  const declaration =
    /(export\s+)?(?:(?:const|let|var)\s+(?!enum\b)([A-Za-z_$][\w$]*)(?![\w$])\s*|(?:async\s+)?function\*?\s*([A-Za-z_$][\w$]*))/y;
  let depth = 0;
  for (let i = 0; i < source.length; i++) {
    const skip = skipNonCode(source, i);
    if (skip >= 0) {
      i = skip;
      continue;
    }
    const c = source[i];
    if (c === '{' || c === '[' || c === '(') depth++;
    else if (c === '}' || c === ']' || c === ')') depth--;
    else if (depth === 0 && /[eclvaf]/.test(c) && !/[\w$]/.test(source[i - 1] ?? '')) {
      declaration.lastIndex = i;
      const m = declaration.exec(source);
      if (!m) continue;
      const at = m[3] ? -1 : initialiserAt(source, i + m[0].length);
      const fn =
        Boolean(m[3]) ||
        (at >= 0 &&
          /^(?:async\b|function\b|\(|[A-Za-z_$][\w$]*\s*=>)/.test(source.slice(at, at + 200)));
      found.push({ name: m[2] ?? m[3], start: i, exported: Boolean(m[1]), fn });
      i += m[0].length - 1;
    }
  }
  return found;
}

/**
 * Each builder a factory exports, with the exported values its body reads — as paths, so reading
 * `SEED_ORG.code` sets apart that one key and not every value of `SEED_ORG` — directly or through
 * any function it calls, exported or not. A body runs from its declaration to the next one.
 */
function buildersOf(source) {
  const declarations = declarationsOf(source);
  const functions = new Set(declarations.filter((d) => d.fn).map((d) => d.name));
  const values = declarations.filter((d) => d.exported && !d.fn).map((d) => d.name);
  const reads = new Map();
  declarations.forEach((d, k) => {
    if (!d.fn) return;
    const chunk = source.slice(d.start, declarations[k + 1]?.start ?? source.length);
    const body = codeOnly(chunk.slice(chunk.indexOf(d.name) + d.name.length));
    const uses = (n, rest = '') => [
      ...body.matchAll(new RegExp(`${NOT_PROPERTY}${escapeRe(n)}(?![\\w$])${rest}`, 'g')),
    ];
    reads.set(d.name, {
      paths: values.flatMap((v) => uses(v, '((?:\\.[\\w$]+)*)').map((m) => `${v}${m[1]}`)),
      calls: [...functions].filter((n) => n !== d.name && uses(n).length > 0),
    });
  });
  const builders = new Map();
  for (const d of declarations) {
    if (!d.exported || !d.fn) continue;
    const seen = new Set();
    const collect = (n) => {
      if (seen.has(n) || !reads.has(n)) return;
      seen.add(n);
      reads.get(n).calls.forEach(collect);
    };
    collect(d.name);
    builders.set(d.name, new Set([...seen].flatMap((n) => reads.get(n).paths)));
  }
  return builders;
}

/**
 * The factory imports of a file, as [{ local, exported, factory }]: `import { A, B as C } from
 * '@data/factories/<file>'`, and `import * as F from …` as `{ local: 'F', exported: null }`.
 */
function factoryImports(withComments) {
  // A commented-out import is not an import; the paths in the real ones are strings, so kept.
  const source = withoutComments(withComments);
  const imports = [];
  const from = /\s*from\s*['"](?:@data|(?:\.\.?\/)+data)\/factories\/([^'"\s]+?)(?:\.ts)?['"]/
    .source;
  for (const [, names, factory] of source.matchAll(
    // `import makeOrg, { SEED_ORG } from …` names its default first.
    new RegExp(/\bimport\s+(?!type\b)(?:[A-Za-z_$][\w$]*\s*,\s*)?\{([^}]*)\}/.source + from, 'g'),
  )) {
    for (const name of names.split(',').map((n) => n.trim())) {
      const m = name.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
      if (m) imports.push({ local: m[2] ?? m[1], exported: m[1], factory });
    }
  }
  for (const [, local, factory] of source.matchAll(
    new RegExp(/\bimport\s+\*\s+as\s+([A-Za-z_$][\w$]*)/.source + from, 'g'),
  )) {
    imports.push({ local, exported: null, factory });
  }
  return imports;
}

/** The source with its comments blanked and its strings kept. */
function withoutComments(source) {
  let out = '';
  for (let i = 0; i < source.length; i++) {
    const skip = skipNonCode(source, i);
    if (skip < 0) out += source[i];
    else if (source[i] === '/') {
      out += ' ';
      i = skip;
    } else {
      out += source.slice(i, skip + 1);
      i = skip;
    }
  }
  return out;
}

/**
 * The expected values a spec — and the page objects it imports — can reach, as dotted paths.
 *
 * Three shapes are followed, because the authoring agents use all three and each one missed made a
 * suite look better tested than it was: the full `MESSAGES.GROUP.KEY`; an alias for a group,
 * `const S = MESSAGES.SHOP;` then `S.PRICE_200` (2026-10-16: a spec reading twenty values
 * this way was reported as reaching one); and nested groups reached through a chain of aliases,
 * `PRODUCTS = MESSAGES.SHOP.MENU_PRODUCTS`, `product = PRODUCTS.FUDGE`, `product.PRICE`
 * (2026-10-19: eighteen values reported as four). An alias passed whole — `expectProduct(product)`
 * or `Object.values(PRODUCTS)` — reaches every value under it.
 *
 * A name imported from a factory is followed the same way, with its camelCase keys:
 * `const product = PRODUCT_FUDGE;` then `product.price` (2026-10-19: View Bakery Menu run 2 kept
 * every product name and price in a factory, and the score covered one value of twenty).
 */
function constantsReachedBy(
  spec,
  messagesSource = readIfExists(MESSAGES_FILE),
  readFactory = (name) => readIfExists(factoryFile(name)),
  // Filled with the factory values the spec types in — reached, but not expectations.
  found = {},
  // --focused reads the spec and page objects with other tests and members blanked out.
  read = (file) => fs.readFileSync(file, 'utf8'),
) {
  const factoryCache = new Map();
  const factoryInfo = (factory) => {
    if (!factoryCache.has(factory)) {
      const text = readFactory(factory) ?? '';
      factoryCache.set(factory, {
        leaves: factoryLeaves(text).map((l) => `factories/${factory}#${l}`),
        nonValues: nonValueExportsOf(text),
        builders: buildersOf(text),
      });
    }
    return factoryCache.get(factory);
  };
  const source = read(spec);
  const files = pageObjectsOf(source);

  const raw = new Set();
  const inputs = new Set();
  const builtFrom = new Set();
  for (const file of [spec, ...files]) {
    // Code only: a test title or comment that mentions an alias ('product shows price') is not a
    // use of it, and read as one it marked every value under the alias "reached" — values no
    // assertion reads, which then "survived" (review, 2026-10-19).
    const original = read(file);
    // An import names what it imports, and is not a use of it: read as one, every factory value
    // would count as "passed whole".
    let text = codeOnly(original).replace(/\bimport\s[^;]*?\bfrom\s*(?:''|"")\s*;?/g, ' ');
    // Aliases, to a fixed point: one alias may be defined from another. A spec redefines
    // `const product = PRODUCTS.<X>` in every test, one product each, so each definition is kept
    // with its position, and a use resolves to the nearest definition before it (review,
    // 2026-10-20: resolved to all of them, one test typing in `product.name` set apart every
    // product's name in the file).
    const aliases = new Map([['MESSAGES', new Map([[-1, new Set([''])]])]]);
    const define = (name, at, paths) => {
      const definitions = aliases.get(name) ?? new Map();
      const known = definitions.get(at) ?? new Set();
      const before = known.size;
      paths.forEach((p) => known.add(p));
      definitions.set(at, known);
      aliases.set(name, definitions);
      return known.size > before;
    };
    const pathsAt = (name, index) => {
      let nearest = null;
      for (const [at, paths] of aliases.get(name)) {
        if (at < index && (nearest === null || at > nearest[0])) nearest = [at, paths];
      }
      // Used before any definition — a helper defined further down: every definition it may mean.
      return nearest ? nearest[1] : new Set([...aliases.get(name).values()].flatMap((p) => [...p]));
    };
    for (const { local, exported, factory } of factoryImports(original)) {
      const { nonValues, builders } = factoryInfo(factory);
      // A builder's result is data the test feeds in, and so is every value its body reads: the
      // playbook's `SENTINEL_*` constant goes into the record through `buildOrg()`, is stored, and
      // reads back as itself when broken (review, 2026-10-20).
      const called = (name) =>
        new RegExp(
          `${NOT_PROPERTY}${escapeRe(local)}${name ? `\\s*\\.\\s*${escapeRe(name)}` : ''}\\s*\\(`,
        ).test(text);
      for (const [builder, reads] of builders) {
        if (exported === null ? called(builder) : exported === builder && called(null)) {
          for (const value of reads) builtFrom.add(`factories/${factory}#${value}`);
        }
      }
      // Types and builders are never values. Anything else is followed even when the factory holds
      // no string literal for it — `MESSAGES.X`, an enum, a missing file — so a spec that reads it
      // shows as "not locatable" instead of the reference vanishing from the count.
      if (exported !== null && nonValues.has(exported)) continue;
      define(local, -1, [`factories/${factory}#${exported ?? ''}`]);
    }
    // Keys may be camelCase (a factory's `price`); a trailing `.length` or `.trim` past a value is
    // dropped when the paths are resolved below.
    const definition =
      /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::(?:[^=;{]|\{[^}]*\})+)?=\s*([A-Za-z_$][\w$]*)((?:\.[\w$]+)*)\s*;/g;
    // Destructuring names each key as an alias of its own: `const { NAME, price: p } = product;`.
    // Its uses are then followed like any other — added straight to the reached set, a destructured
    // value the test typed in was never seen as input (review, 2026-10-20).
    const destructuring =
      /\b(?:const|let|var)\s*\{([^}]*)\}\s*(?::(?:[^=;{]|\{[^}]*\})+)?=\s*([A-Za-z_$][\w$]*)((?:\.[\w$]+)*)\s*;/g;
    const bindings = function* () {
      for (const m of text.matchAll(definition)) yield [m[1], m[2], m[3], m.index];
      for (const m of text.matchAll(destructuring)) {
        for (const binding of m[1].split(',')) {
          const b = binding.match(/^\s*([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$]*))?\s*(?:=|$)/);
          if (b) yield [b[2] ?? b[1], m[2], `${m[3] ?? ''}.${b[1]}`, m.index];
        }
      }
    };
    for (let grew = true; grew; ) {
      grew = false;
      for (const [name, base, suffix, at] of bindings()) {
        if (!aliases.has(base) || name === 'MESSAGES') continue;
        const paths = [...pathsAt(base, at)].map((prefix) => joinPath(prefix, suffix));
        if (define(name, at, paths)) grew = true;
      }
    }
    const each = (name, index, fn) => pathsAt(name, index).forEach(fn);
    // A definition is not a use: `const product = PRODUCTS.FUDGE` reads nothing until `product.X`.
    // Nor is a destructuring — its keys were counted above; its `= product;` is not "passed whole".
    // Blanked to the same length, so every position above still points where it did.
    const blank = (whole) => whole.replace(/[^\n]/g, ' ');
    text = text.replace(definition, (whole, name, base) =>
      aliases.has(base) ? blank(whole) : whole,
    );
    text = text.replace(destructuring, (whole, keys, base) =>
      aliases.has(base) ? blank(whole) : whole,
    );
    // A factory value handed to an input call is data the test types in, not an expectation: break
    // it and the page shows the sentinel the test just typed, the check that reads it back passes,
    // and a sound round-trip is reported as a survivor (review, 2026-10-20). Messages are the
    // application's own text, never typed in, so this applies to factory values only.
    const reach = (path, index) => {
      raw.add(path);
      if (path.startsWith('factories/') && INPUT_CALL.test(enclosingCall(text, index) ?? '')) {
        inputs.add(path);
      }
    };
    for (const name of aliases.keys()) {
      for (const m of text.matchAll(
        new RegExp(`${NOT_PROPERTY}${escapeRe(name)}((?:\\.[\\w$]+)+)`, 'g'),
      )) {
        each(name, m.index, (prefix) => reach(joinPath(prefix, m[1]), m.index));
      }
      if (name === 'MESSAGES') continue;
      // Passed whole — or spread, `{ ...SEED_ORG, code }` — it reaches everything under it.
      for (const m of text.matchAll(
        new RegExp(`${NOT_PROPERTY}${escapeRe(name)}(?![\\w$]|\\s*\\.)`, 'g'),
      )) {
        each(name, m.index, (prefix) => reach(prefix, m.index));
      }
    }
  }

  const factoryLeafLabels = [...factoryCache.values()].flatMap((f) => f.leaves);
  const isReference = (p) => {
    const factory = p.match(FACTORY_LABEL);
    // A builder reached through a namespace, `F.buildOrg()`, is no reference either.
    if (factory) return !factoryCache.get(factory[1])?.nonValues.has(factory[2].split('.')[0]);
    return p.includes('.');
  };
  const leaves = [...(messagesSource ? leafPaths(messagesSource) : []), ...factoryLeafLabels];
  const leafSet = new Set(leaves);
  const resolve = (path) => {
    if (leaves.length === 0) return isReference(path) ? [path] : [];
    let p = path;
    // `product.price.length` reads `product.price`: past a value, a segment is a property of the
    // string, not a key. Only past a VALUE — a path through a missing group stays unlocatable.
    if (!leaves.some((l) => isUnder(l, p))) {
      for (let q = p; q.includes('.'); ) {
        q = q.slice(0, q.lastIndexOf('.'));
        if (leafSet.has(q)) {
          p = q;
          break;
        }
      }
    }
    const under = leaves.filter((l) => isUnder(l, p));
    // A path that names no value at all is kept, so it is reported as "not locatable" rather than
    // silently dropped — a reference the tool cannot resolve is something to see, not to hide.
    return under.length ? under : isReference(p) ? [p] : [];
  };
  const typedIn = new Set([...inputs, ...builtFrom].flatMap(resolve));
  found.inputs = [...typedIn];
  return [...new Set([...raw].flatMap(resolve))].filter((c) => !typedIn.has(c));
}

/** The page-object files a spec imports through `@pages/…`. */
function pageObjectsOf(source) {
  const pages = [...source.matchAll(/from\s+['"]@pages\/([^'"]+)['"]/g)].map((m) => m[1]);
  return listFilesRecursive(path.join(ROOT, 'tests', 'pages'), '.ts').filter((f) => {
    const rel = path.relative(path.join(ROOT, 'tests', 'pages'), f).replace(/\\/g, '/');
    return pages.some((p) => rel === `${p}.ts` || rel === p);
  });
}

/**
 * A call that hands its arguments to the application as input: Playwright's own, and page-object
 * methods named for entering data. A value passed to one is typed in, so breaking it proves nothing.
 */
// The verbs follow page-object-author's own intent methods (`submitSearch(term)`, `create*`): the
// page object does the `fill` on a parameter, out of this tool's sight. `select*`/`add*`/`click*`
// are left out — a sentinel there fails to find its target, so it is caught anyway.
const INPUT_CALL =
  /^(?:pressSequentially|setInputFiles|insertText|(?:fill|type|enter|create|register|submit|search|update|edit|set)(?:[A-Z]\w*)?)$/;

/** Calls that only wrap a value — `fill(String(X))` is a `fill`. */
const WRAPPER_CALL = /^(?:String|Number|Boolean|encodeURIComponent|encodeURI|escapeRegExp)$/;
/** Keywords a `(` can follow without being a call. */
const GROUPING_KEYWORD = /^(?:await|return|typeof|void|yield|in|of|delete|throw|case|new)$/;

/** The name of the call whose argument list contains `index` — `create` in `org.create(X)` — or null. */
function enclosingCall(text, index) {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    const c = text[i];
    if (c === ')' || c === ']' || c === '}') depth++;
    // An unclosed `{` or `[` is an object or array argument, `create({ name: X })`: look past it.
    else if (c === '[' || c === '{') depth = Math.max(0, depth - 1);
    else if (c === '(') {
      if (depth > 0) {
        depth--;
        continue;
      }
      const name = /([A-Za-z_$][\w$]*)\s*$/.exec(text.slice(Math.max(0, i - 80), i));
      // A grouping paren — `fillName((X ?? '').trim())`, `fill(await (X))` — or a wrapper: the
      // call is further out.
      if (!name || WRAPPER_CALL.test(name[1]) || GROUPING_KEYWORD.test(name[1])) continue;
      return name[1];
    } else if (c === ';' && depth === 0) return null;
  }
  return null;
}

/**
 * `prefix` + `.KEY…`. A namespace import's prefix, `factories/<file>#`, takes its first key without
 * the dot; MESSAGES' empty prefix takes none either.
 */
function joinPath(prefix, suffix) {
  if (prefix.endsWith('#')) return prefix + suffix.replace(/^\./, '');
  return `${prefix}${suffix}`.replace(/^\./, '');
}

/** Whether `leaf` is the value at `path`, or one under it. */
function isUnder(leaf, path) {
  return leaf === path || leaf.startsWith(path.endsWith('#') ? path : `${path}.`);
}

// Where a `/` starts a regex literal rather than dividing: after an operator, an opening bracket, an
// arrow, or a keyword that takes an expression. After a value (a name, `)`, `]`, a number) it divides.
// Not after a postfix `++`/`--` (`i++ / 2` divides), not after `<` (a TSX `</` closes a tag), and a
// keyword only when it is not a property (`opts.new / 2` divides).
const REGEX_CAN_START =
  /(^|(?<![+-])[+-]|[(,=:[!&|?{};>*%~^]|(?<![.$\w])(?:return|typeof|case|in|of|delete|void|throw|new|instanceof|yield|await))\s*$/;

/**
 * The source with comments and string text blanked out, so only code is searched for uses. A
 * template literal keeps its `${…}` expressions — `${product.NAME}` is a real use — and loses its
 * text.
 */
function codeOnly(source) {
  let out = '';
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      i = end < 0 ? source.length : end - 1;
      out += ' ';
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 1;
      out += ' ';
    } else if (c === '/' && REGEX_CAN_START.test(out.slice(-40))) {
      // A regex literal — `/Baker's/i` — whose apostrophe would otherwise open a "string" and
      // swap code and text for the rest of the file. A `/` after an operator or opening bracket
      // starts a regex; after a value it divides.
      let inClass = false;
      for (i += 1; i < source.length; i++) {
        if (source[i] === '\\') i++;
        else if (source[i] === '[') inClass = true;
        else if (source[i] === ']') inClass = false;
        else if ((source[i] === '/' && !inClass) || source[i] === '\n') break;
      }
      out += '//';
    } else if (c === "'" || c === '"') {
      i = skipString(source, i);
      out += `${c}${c}`;
    } else if (c === '`') {
      out += '`';
      for (i += 1; i < source.length && source[i] !== '`'; i++) {
        if (source[i] === '\\') i++;
        else if (source[i] === '$' && source[i + 1] === '{') {
          // Keep the expression, to its matching brace.
          let depth = 0;
          for (; i < source.length; i++) {
            out += source[i];
            if (source[i] === '{') depth++;
            else if (source[i] === '}' && --depth === 0) break;
          }
        }
      }
      out += '`';
    } else {
      out += c;
    }
  }
  return out;
}

function readIfExists(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/** The `{ … }` block a key opens inside [from, to), as [open, close] indexes, or null. */
function childBlock(source, from, to, key, brackets = false) {
  const at = directChild(source, from, to, new RegExp(`^${escapeRe(key)}\\s*:\\s*\\{`), brackets);
  if (at < 0) return null;
  const open = source.indexOf('{', at);
  const close = closingBrace(source, open, to);
  return close < 0 ? null : [open, close];
}

/** Index of the `}` that closes the `{` at `open`, searching before `to`; or -1. */
function closingBrace(source, open, to) {
  let depth = 0;
  for (let i = open; i < to; i++) {
    const c = source[i];
    const skip = skipNonCode(source, i);
    if (skip >= 0) i = skip;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

/**
 * Index of the first match of `re` at depth 1 of the block spanning [from, to), or -1. With
 * `brackets`, `[` and `(` count as depth too, as in objectLeaves: in a factory,
 * `label: pick(sale ? price : 'x')` is not the object's own `price` (review, 2026-10-20). messages.ts
 * keeps braces only, as before — a regex literal there (`/[(]/`) would otherwise unbalance the count.
 */
function directChild(source, from, to, re, brackets = false) {
  const opens = brackets ? '{[(' : '{';
  const closes = brackets ? '}])' : '}';
  let depth = 0;
  for (let i = from; i < to; i++) {
    const c = source[i];
    const skip = skipNonCode(source, i);
    if (skip >= 0) {
      i = skip;
      continue;
    }
    if (opens.includes(c)) depth++;
    else if (closes.includes(c)) depth--;
    else if (depth === 1 && /[\w$]/.test(c) && !/[\w$]/.test(source[i - 1])) {
      if (re.test(source.slice(i, i + 200))) return i;
    }
  }
  return -1;
}

/**
 * If a string or comment starts at `i`, the index of its last character; otherwise -1. Comments
 * matter: `// the live site's own heading` opened a "string" at the apostrophe and swallowed the
 * rest of the file, so every value after it was reported as not locatable (2026-10-19).
 */
function skipNonCode(source, i) {
  const c = source[i];
  if (c === "'" || c === '"' || c === '`') return skipString(source, i);
  if (c === '/' && source[i + 1] === '/') {
    const end = source.indexOf('\n', i);
    return end < 0 ? source.length : end - 1;
  }
  if (c === '/' && source[i + 1] === '*') {
    const end = source.indexOf('*/', i + 2);
    return end < 0 ? source.length : end + 1;
  }
  return -1;
}

function skipString(source, i) {
  const quote = source[i];
  for (let j = i + 1; j < source.length; j++) {
    if (source[j] === '\\') j++;
    else if (source[j] === quote) return j;
  }
  return source.length;
}

/** Replace one string value, named by its dotted path, in messages.ts. Returns the new source, or null. */
function mutate(source, constant) {
  const parts = constant.split('.');
  const key = parts.pop();
  // Walk down block by block, each key looked for only at its own level — a bare key search would
  // hit a same-named key in another group (every product has a NAME) and mutate an expectation this
  // spec never reads, which reports a false survivor.
  const root = source.search(/\bMESSAGES\s*=\s*\{/);
  let block = root < 0 ? null : [source.indexOf('{', root), source.length];
  for (const part of parts) {
    if (!block) return null;
    block = childBlock(source, block[0], block[1] + 1, part);
  }
  return block ? replaceKeyIn(source, block, key) : null;
}

/**
 * Replace one value a factory exports — `EXPORT` or `EXPORT.key[.key…]` — in the factory's source.
 * Returns the new source, or null. Keys are looked for block by block, as in `mutate`: every
 * product has a `name`, and the wrong one would report a false survivor.
 */
function mutateFactory(source, dotted) {
  const [exported, ...keys] = dotted.split('.');
  // The same declarations factoryLeaves lists — never one inside a comment.
  const declared = exportsOf(source).find((d) => d.name === exported);
  if (!declared) return null;
  const { at } = declared;
  if (keys.length === 0) return /['"`]/.test(source[at]) ? replaceStringAt(source, at) : null;
  if (source[at] !== '{') return null;
  const close = closingBrace(source, at, source.length);
  let block = close < 0 ? null : [at, close];
  const key = keys.pop();
  for (const part of keys) {
    if (!block) return null;
    block = childBlock(source, block[0], block[1] + 1, part, true);
  }
  return block ? replaceKeyIn(source, block, key, true) : null;
}

/** The string value of `key` directly inside `block`, replaced with the sentinel; or null. */
function replaceKeyIn(source, block, key, brackets = false) {
  const at = directChild(
    source,
    block[0],
    block[1] + 1,
    new RegExp(`^${escapeRe(key)}\\s*:\\s*['"\`]`),
    brackets,
  );
  if (at < 0) return null;
  return replaceStringAt(source, source.slice(at).search(/['"`]/) + at);
}

function replaceStringAt(source, quoteAt) {
  const end = skipString(source, quoteAt);
  const quote = source[quoteAt];
  return source.slice(0, quoteAt) + quote + SENTINEL + quote + source.slice(end + 1);
}

// ── --focused: which tests reach which value ──────────────────────────────────────────────────
// Every way this can go wrong must run MORE tests, never fewer: a test left out that would have
// caught a value reports a false survivor. So a test or member that cannot be cut out cleanly stays
// in every test's copy (shared), and a value no single test reaches runs the whole spec.

const blankOut = (s) => s.replace(/[^\n]/g, ' ');

/**
 * The source with comments, string text and regex literals blanked (quotes and newlines kept), so
 * every index still points where it did — codeOnly, without its change of length.
 */
function maskCode(source) {
  let out = '';
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '`') {
      let j = i + 1;
      let text = '';
      for (; j < source.length && source[j] !== '`'; j++) {
        if (source[j] === '\\') {
          text += blankOut(source.slice(j, j + 2));
          j++;
        } else if (source[j] === '$' && source[j + 1] === '{') {
          let k = j + 1;
          for (let depth = 0; k < source.length; k++) {
            if (source[k] === '{') depth++;
            else if (source[k] === '}' && --depth === 0) break;
          }
          text += `$${maskCode(source.slice(j + 1, k + 1))}`;
          j = k;
        } else text += blankOut(source[j]);
      }
      out += `\`${text}${j < source.length ? '`' : ''}`;
      i = j;
    } else if (c === '/' && !'/*'.includes(source[i + 1]) && REGEX_CAN_START.test(out.slice(-40))) {
      let j = i + 1;
      for (let inClass = false; j < source.length; j++) {
        if (source[j] === '\\') j++;
        else if (source[j] === '[') inClass = true;
        else if (source[j] === ']') inClass = false;
        else if ((source[j] === '/' && !inClass) || source[j] === '\n') break;
      }
      if (source[j] === '/') out += `/${blankOut(source.slice(i + 1, j))}/`;
      else out += blankOut(source.slice(i, j)) + (source[j] ?? '');
      i = Math.min(j, source.length);
    } else {
      const end = skipNonCode(source, i);
      if (end < 0) out += c;
      else if (c === '/') out += blankOut(source.slice(i, end + 1));
      else out += c + blankOut(source.slice(i + 1, end)) + (source[end] ?? '');
      if (end >= 0) i = end;
    }
  }
  return out;
}

/** In masked code: the index of the bracket that closes the one at `open`, or -1. */
function closingOf(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if ('([{'.includes(code[i])) depth++;
    else if (')]}'.includes(code[i]) && --depth === 0) return i;
  }
  return -1;
}

const blankRanges = (text, ranges) =>
  ranges.reduce(
    (t, r) => t.slice(0, r.start) + blankOut(t.slice(r.start, r.end)) + t.slice(r.end),
    text,
  );

// `test.fail()` or `test.slow()` inside a test annotates it; with a modifier, only a title declares one.
const TEST_CALL = /(?<![\w$.])test(?:\.(only|skip|fixme|fail|slow))?\s*\(/g;

/** The tests a spec declares, as [{ line, start, end }] — `line` is what `<spec>:<line>` selects. */
function testsOf(source) {
  const code = maskCode(source);
  const tests = [];
  for (const m of code.matchAll(TEST_CALL)) {
    const open = m.index + m[0].length - 1;
    if (m[1] && !/^\s*['"`]/.test(code.slice(open + 1))) continue;
    if (tests.length > 0 && m.index < tests.at(-1).end) continue;
    const end = closingOf(code, open);
    if (end < 0) return [];
    tests.push({ line: source.slice(0, m.index).split('\n').length, start: m.index, end: end + 1 });
  }
  return tests;
}

const MEMBER_HEAD =
  /^[ \t]*(?:(?:public|private|protected|static|readonly|override|async|get|set)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>()]*>)?\s*\(/gm;
const NOT_A_MEMBER = /^(?:if|for|while|switch|catch|with|return|await|constructor)$/;

/**
 * The methods and getters of a page object, as [{ name, start, end }]. Fields, constructors, arrow
 * properties and anything with a return type this cannot read are left out: they stay shared.
 */
function membersOf(source) {
  const code = maskCode(source);
  const members = [];
  for (const m of code.matchAll(MEMBER_HEAD)) {
    if (NOT_A_MEMBER.test(m[1]) || (members.length > 0 && m.index < members.at(-1).end)) continue;
    const params = closingOf(code, m.index + m[0].length - 1);
    // A return type ending in `<`, `|`, `&` or `,` opens an object type, not the body.
    const body =
      params < 0 ? null : /^\s*(?::[^{};=]*[^{};=<|&,\s])?\s*\{/.exec(code.slice(params + 1));
    const end = body ? closingOf(code, params + body[0].length) : -1;
    if (end >= 0) members.push({ name: m[1], start: m.index, end: end + 1 });
  }
  return members;
}

/** Every `.name` a piece of masked code touches: the members it may reach. */
const memberRefs = (code) => [...code.matchAll(/\.\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);

/**
 * Each value `constantsReachedBy` finds, with the lines of the tests that reach it: the spec read
 * once per test with every other test blanked, and its page objects with every member that test
 * cannot reach (by `.name`, followed through members) blanked. A value missing from the map — or
 * every value, for a spec with fewer than two tests or serial ones — runs the whole spec.
 */
function testsReaching(
  spec,
  messagesSource = readIfExists(MESSAGES_FILE),
  readFactory = (name) => readIfExists(factoryFile(name)),
  read = (file) => fs.readFileSync(file, 'utf8'),
) {
  const source = read(spec);
  const tests = testsOf(source);
  const reach = new Map();
  // Serial tests lean on the ones before them: run alone, one fails for that and reads as caught.
  if (tests.length < 2 || /\bmode\s*:\s*['"]serial['"]|\.describe\.serial\b/.test(source))
    return reach;
  const pages = pageObjectsOf(source).map((file) => {
    const text = read(file);
    const members = membersOf(text);
    const code = maskCode(text);
    return { file, text, members, code, shared: memberRefs(maskCode(blankRanges(text, members))) };
  });
  for (const test of tests) {
    const specText = blankRanges(
      source,
      tests.filter((t) => t !== test),
    );
    const names = new Set([...memberRefs(maskCode(specText)), ...pages.flatMap((p) => p.shared)]);
    const kept = new Set();
    for (let grew = true; grew; ) {
      grew = false;
      for (const p of pages) {
        for (const m of p.members) {
          if (kept.has(m) || !names.has(m.name)) continue;
          kept.add(m);
          memberRefs(p.code.slice(m.start, m.end)).forEach((n) => names.add(n));
          grew = true;
        }
      }
    }
    const texts = new Map([
      [spec, specText],
      ...pages.map((p) => [
        p.file,
        blankRanges(
          p.text,
          p.members.filter((m) => !kept.has(m)),
        ),
      ]),
    ]);
    for (const c of constantsReachedBy(spec, messagesSource, readFactory, {}, (f) =>
      texts.has(f) ? texts.get(f) : read(f),
    )) {
      reach.set(c, [...(reach.get(c) ?? []), test.line]);
    }
  }
  return reach;
}

/** Where an expectation lives: its file, its path inside that file, and how to break it there. */
function targetOf(constant) {
  const factory = constant.match(FACTORY_LABEL);
  return factory
    ? {
        file: factoryFile(factory[1]),
        path: factory[2],
        mutateIn: mutateFactory,
      }
    : { file: MESSAGES_FILE, path: constant, mutateIn: mutate };
}

// ── --batched: several values per run, no test reaching two of them ─────────────────────────────

/**
 * The values in rounds, as arrays: within a round no test reaches two values, so a failed test
 * names the one value it broke. Greedy colouring, the most-reached value first. A value with no
 * tests of its own (it runs the whole spec) is a round alone.
 */
function roundsOf(constants, focus) {
  const shared = [];
  const reached = constants.filter((c) => focus.has(c));
  for (const c of reached.sort((a, b) => focus.get(b).length - focus.get(a).length)) {
    let round = shared.find((r) => focus.get(c).every((l) => !r.tests.has(l)));
    if (!round) shared.push((round = { values: [], tests: new Set() }));
    round.values.push(c);
    focus.get(c).forEach((l) => round.tests.add(l));
  }
  const alone = constants.filter((c) => !focus.has(c)).map((c) => ({ values: [c] }));
  return [...shared, ...alone].map((r) => r.values);
}

/**
 * The round's values with each one's file mutated, starting from `originals` — several values in
 * one file are broken together. `files` maps each file to its mutated text.
 */
function mutateRound(values, originals) {
  const files = new Map();
  const live = [];
  const unlocatable = [];
  for (const constant of values) {
    const target = targetOf(constant);
    const before = files.get(target.file) ?? originals.get(target.file);
    const after = before === undefined ? null : target.mutateIn(before, target.path);
    if (after === null || after === before) unlocatable.push(constant);
    else {
      files.set(target.file, after);
      live.push(constant);
    }
  }
  return { files, live, unlocatable };
}

/** Writes the mutated files, runs, and puts each back as it was — whatever the run did. */
function withMutated(files, originals, run) {
  try {
    for (const [file, text] of files) fs.writeFileSync(file, text, 'utf8');
    return run();
  } finally {
    for (const file of files.keys()) fs.writeFileSync(file, originals.get(file), 'utf8');
  }
}

/**
 * Each value of a run as 'caught', 'survived', or the reason it got no verdict. One value alone is
 * judged by the exit status, as before --batched. Several by `report`, Playwright's JSON: caught
 * when a test reaching it failed, survived when every one passed or was skipped, no verdict when
 * any one has no result (a crash, a timeout, an interrupted run, no report at all).
 */
function verdictsOf(values, focus, run, report) {
  if (run.status === null || run.error) {
    // Killed, timed out, or never started: no verdict, so neither caught nor survived.
    const why = run.error ? run.error.code || run.error.message : run.signal;
    return new Map(values.map((c) => [c, why]));
  }
  if (values.length === 1) return new Map([[values[0], run.status === 0 ? 'survived' : 'caught']]);
  const outcomes = new Map();
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const ran = t.results?.length > 0 && !t.results.some((r) => r.status === 'interrupted');
        outcomes.set(spec.line, [...(outcomes.get(spec.line) ?? []), ran ? t.status : 'none']);
      }
    }
    (suite.suites ?? []).forEach(walk);
  };
  (report?.suites ?? []).forEach(walk);
  return new Map(
    values.map((c) => {
      const seen = focus.get(c).flatMap((l) => outcomes.get(l) ?? ['none']);
      if (seen.includes('unexpected')) return [c, 'caught'];
      const missing = seen.filter((s) => s !== 'expected' && s !== 'skipped').length;
      return [
        c,
        missing === 0 ? 'survived' : `${missing} of its ${seen.length} test(s) gave no result`,
      ];
    }),
  );
}

module.exports = {
  constantsReachedBy,
  mutate,
  mutateFactory,
  SENTINEL,
  maskCode,
  testsOf,
  membersOf,
  testsReaching,
  roundsOf,
  mutateRound,
  withMutated,
  verdictsOf,
};

// Everything below runs only as a command. Required as a module — which is how the pure
// halves above are tested without a live application — it defines and exits.
if (require.main !== module) return;

const args = process.argv.slice(2);
const limitIndex = args.indexOf('--limit');
const limit = limitIndex >= 0 ? Number(args[limitIndex + 1]) : Infinity;
if (!(limit === Infinity || (Number.isInteger(limit) && limit > 0))) {
  // A typo here used to slice to nothing and report "reaches no expectation": a false FAIL.
  console.error('[negative-control] --limit takes a positive whole number');
  process.exit(2);
}
const batched = args.includes('--batched');
const focused = batched || args.includes('--focused');
const optionValues = new Set([limitIndex].filter((i) => i >= 0).map((i) => i + 1));
const specArg = args.find((a, i) => !a.startsWith('--') && !optionValues.has(i));

// A run killed mid-mutation (Ctrl-C, a container stop, SIGKILL) never reaches `finally`, and a
// signal handler cannot help: the loop is synchronous, so a handler would only run after it. So the
// originals are kept on disk for the length of the run, and the NEXT run repairs from them before it
// does anything else (review, 2026-10-19). In .playwright/ (never published — data/ is), not named
// *.ts (no type check reads it), and git-ignored. JSON — `{ files: { "<relative path>": text } }` —
// since a run edits factories as well as messages.ts; plain text is a backup from before that. The
// name still says "messages" so that a backup left by the earlier version is found and repaired.
const BACKUP_FILE = path.join(ROOT, '.playwright', 'negative-control.messages.backup');

const relativeToRoot = (file) => path.relative(ROOT, file).replace(/\\/g, '/');

/** Every file this tool may have mutated, relative to the root. */
function expectationFiles() {
  return [MESSAGES_FILE, ...FACTORY_DIRS.flatMap((dir) => listFilesRecursive(dir, '.ts'))].map(
    relativeToRoot,
  );
}

const holdsMutation = (rel) => {
  const file = path.join(ROOT, rel);
  return fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(SENTINEL);
};

function readBackup() {
  const text = fs.readFileSync(BACKUP_FILE, 'utf8');
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed.files === 'object' && parsed.files !== null) return parsed.files;
  } catch {
    // Not JSON: a backup of messages.ts alone, written before factories were covered.
  }
  return { 'data/messages.ts': text };
}

function repairInterruptedRun() {
  if (fs.existsSync(BACKUP_FILE)) {
    const saved = readBackup();
    // Only a file that still holds the sentinel is put back. One without it was repaired some other
    // way (a benchmark restore, git) and may since hold newer work, which the old copy would erase.
    const mutated = Object.keys(saved).filter(holdsMutation);
    if (mutated.length > 0) {
      for (const rel of mutated) fs.writeFileSync(path.join(ROOT, rel), saved[rel], 'utf8');
      fs.unlinkSync(BACKUP_FILE);
      console.error(
        `[negative-control] an earlier run was interrupted mid-mutation; restored ${mutated.join(', ')}.`,
      );
    } else {
      const aside = `${BACKUP_FILE}.stale-${Date.now()}`;
      fs.renameSync(BACKUP_FILE, aside);
      console.error(
        `[negative-control] a leftover backup was set aside (${path.relative(ROOT, aside)}); no file it lists holds a mutation, so none was changed.`,
      );
    }
  }
  // Whatever a backup covered, no expectation file may still hold the sentinel.
  const mutated = expectationFiles().filter(holdsMutation);
  if (mutated.length > 0) {
    console.error(
      `[negative-control] ${mutated.join(', ')} hold(s) a mutation and there is no backup to restore from — ` +
        'restore from git before running this again.',
    );
    process.exit(2);
  }
}

repairInterruptedRun();
if (args.includes('--repair-only')) process.exit(0);

if (!specArg) {
  console.error(
    'usage: npm run mutate -- <spec-path> [--limit N] [--focused] [--batched]\n\n' +
      'Runs the spec once per expectation, each time with that expectation replaced by a value\n' +
      'that cannot appear on any page. Every run MUST fail; one that passes is an assertion that\n' +
      'is not checking what it claims to.\n',
  );
  process.exit(2);
}

const specPath = path.isAbsolute(specArg) ? specArg : path.join(ROOT, specArg);
if (!fs.existsSync(specPath)) {
  console.error(`[negative-control] no such spec: ${specArg}`);
  process.exit(2);
}

const relSpec = path.relative(ROOT, specPath).replace(/\\/g, '/');
const reached = {};
const constants = constantsReachedBy(specPath, undefined, undefined, reached).slice(
  0,
  limit === Infinity ? undefined : limit,
);

// Listed first, so a spec that reaches nothing BUT input still shows what was set aside.
for (const value of reached.inputs ?? []) {
  console.log(`  input     ${value} — typed in by the test, so not an expectation; left alone`);
}

if (constants.length === 0) {
  console.error(
    `\n[negative-control] FAIL — ${relSpec} reaches no expectation` +
      `${reached.inputs?.length ? ' (only the input listed above)' : ''}.\n\n` +
      'Every assertion in this framework compares the page against a constant in data/messages.ts\n' +
      'or a value exported from data/factories/.\n' +
      'A spec that reaches none is asserting against literals inlined somewhere, or against nothing\n' +
      'at all — and either way there is no expectation here that could be broken on purpose.\n',
  );
  process.exit(1);
}

// Every file a mutation will touch, read once: each mutation starts from — and is undone to — this.
const originals = new Map();
for (const { file } of constants.map(targetOf)) {
  if (!originals.has(file) && fs.existsSync(file))
    originals.set(file, fs.readFileSync(file, 'utf8'));
}
const survivors = [];
const caught = [];
const unmutatable = [];
const unmeasured = [];

// --batched: where a round's JSON report is written (git-ignored), and how many tests run at once —
// the tests are independent and playwright.config.ts is fullyParallel.
const ROUND_REPORT = path.join(ROOT, '.playwright', 'tmp', 'negative-control.round.json');
const BATCH_WORKERS = 4;

const runSuite = (locations = [relSpec], extra = [], reporter = 'line') =>
  spawnSync(
    'npx',
    ['playwright', 'test', ...locations, `--reporter=${reporter}`, '--retries=0', ...extra],
    {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 900000,
      shell: process.platform === 'win32',
      env:
        reporter === 'line'
          ? process.env
          : { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: ROUND_REPORT },
    },
  );

console.log(`\n[negative-control] ${relSpec}`);

// THE BASELINE. "Caught" means the suite went red BECAUSE an expectation was broken, which is only
// true if it is green when nothing is. Without this, a suite that fails for any other reason — the
// site down, no test selected, a flaky test — scores every expectation as caught.
const baseline = runSuite();
if (baseline.status !== 0) {
  console.error(
    `\n[negative-control] CANNOT MEASURE — ${relSpec} does not pass with nothing broken, so a red ` +
      'run would prove nothing. Fix or stabilise the suite first.\n',
  );
  process.exit(3);
}
console.log(
  `  baseline passes; ${constants.length} expectation(s) to break, ` +
    `${batched ? 'in rounds' : 'one at a time'}\n`,
);

// --focused: `<spec>:<line>` silently selects nothing for a line that holds no test, and "no tests"
// fails the run, which would read as caught. So the lines are listed once, and a value with a line
// Playwright does not list runs the whole spec.
const focus = focused ? testsReaching(specPath) : new Map();
if (focus.size > 0) {
  const lines = [...new Set([...focus.values()].flat())];
  const listed = runSuite(
    lines.map((l) => `${relSpec}:${l}`),
    ['--list'],
  );
  const found = new Set(
    [...(listed.status === 0 ? listed.stdout : '').matchAll(/:(\d+):\d+ /g)].map((m) => +m[1]),
  );
  for (const [constant, at] of focus) if (!at.every((l) => found.has(l))) focus.delete(constant);
}
if (focused) {
  console.log(
    `  focused: each run stops at its first failure; ${focus.size} of ${constants.length} run only ` +
      'the tests that reach them, the rest the whole spec\n',
  );
}
const runMutant = (constant) =>
  focused
    ? runSuite(
        focus.has(constant) ? focus.get(constant).map((l) => `${relSpec}:${l}`) : undefined,
        ['--max-failures=1'],
      )
    : runSuite();
const rounds = batched ? roundsOf(constants, focus) : constants.map((c) => [c]);
if (batched) {
  console.log(
    `  batched: ${constants.length} value(s) in ${rounds.length} run(s); a run of several runs ` +
      'every test they reach, and each test reaches one of them\n',
  );
}
/** A round of several values: every test they reach, to the end, with a fresh JSON report. */
function runRound(values) {
  if (values.length === 1) return runMutant(values[0]);
  const lines = [...new Set(values.flatMap((c) => focus.get(c)))].sort((a, b) => a - b);
  fs.rmSync(ROUND_REPORT, { force: true });
  return runSuite(
    lines.map((l) => `${relSpec}:${l}`),
    [`--workers=${Math.min(lines.length, BATCH_WORKERS)}`],
    'line,json',
  );
}
function readRoundReport() {
  try {
    return JSON.parse(fs.readFileSync(ROUND_REPORT, 'utf8'));
  } catch {
    // No report, or a torn one: verdictsOf then gives every value of the round no verdict.
    return null;
  }
}

fs.mkdirSync(path.dirname(BACKUP_FILE), { recursive: true });
fs.writeFileSync(
  BACKUP_FILE,
  JSON.stringify({
    files: Object.fromEntries([...originals].map(([f, t]) => [relativeToRoot(f), t])),
  }),
  'utf8',
);
try {
  for (const round of rounds) {
    const { files, live, unlocatable } = mutateRound(round, originals);
    for (const constant of unlocatable) {
      unmutatable.push(constant);
      console.log(
        `  ?     ${constant} — could not be located in ${relativeToRoot(targetOf(constant).file)}`,
      );
    }
    if (live.length === 0) continue;
    // Undone before the next round, so only this round's expectations are ever broken at a time.
    const run = withMutated(files, originals, () => runRound(live));
    const verdicts = verdictsOf(live, focus, run, live.length > 1 ? readRoundReport() : null);
    for (const constant of live) {
      const verdict = verdicts.get(constant);
      if (verdict === 'survived') {
        survivors.push(constant);
        console.log(`  SURVIVED  ${constant} — the suite passed with this expectation broken`);
      } else if (verdict === 'caught') {
        caught.push(constant);
        console.log(`  caught    ${constant}`);
      } else {
        unmeasured.push(constant);
        console.log(`  ??    ${constant} — no verdict (${verdict})`);
      }
    }
  }
} finally {
  // Byte-exact restore, always. These files are real source that every spec reads; leaving a
  // sentinel in one would break the suite for everybody and look like a genuine regression.
  const unrestored = [];
  for (const [file, original] of originals) {
    // Only a file that differs is written: rewriting an untouched factory would erase an edit made
    // to it during the run for nothing.
    if (fs.readFileSync(file, 'utf8') === original) continue;
    fs.writeFileSync(file, original, 'utf8');
    if (fs.readFileSync(file, 'utf8') !== original) unrestored.push(relativeToRoot(file));
  }
  fs.rmSync(ROUND_REPORT, { force: true });
  if (unrestored.length > 0) {
    console.error(
      `\n[negative-control] ${unrestored.join(', ')} could NOT be restored — the originals are in ` +
        `${path.relative(ROOT, BACKUP_FILE)}.`,
    );
    process.exit(2);
  }
  fs.unlinkSync(BACKUP_FILE);
}

console.log(
  `\n  ${caught.length} caught · ${survivors.length} survived` +
    (unmutatable.length ? ` · ${unmutatable.length} not locatable` : '') +
    (unmeasured.length ? ` · ${unmeasured.length} not measured` : ''),
);

if (survivors.length > 0) {
  console.error(`\n[negative-control] FAIL — ${survivors.length} expectation(s) survived:\n`);
  for (const s of survivors) console.error(`  ✗ ${s}`);
  console.error(
    '\nThe suite passed with each of these deliberately wrong. Whatever the assertion that reads\n' +
      'them is checking, it is not that — so this suite would stay green through the regression it\n' +
      'was written to catch, and every signal downstream of it would repeat that claim.\n',
  );
  if (survivors.some((s) => FACTORY_LABEL.test(s))) {
    console.error(
      'A factory value survives the same way if the test types it in through a call this tool does\n' +
        'not know as input, then reads it back — check those before blaming the assertion.\n',
    );
  }
  process.exit(1);
}

if (unmeasured.length > 0) {
  // Not a pass: these were never checked (review, 2026-10-19).
  console.error(
    `\n[negative-control] INCOMPLETE — ${unmeasured.length} expectation(s) got no verdict (killed, ` +
      'timed out or never started), so this run proves nothing about them.\n',
  );
  process.exit(4);
}

if (caught.length === 0) {
  // Everything was "not locatable": nothing was broken, so nothing was shown to be checked. OK here
  // would be a perfect score for measuring nothing (review, 2026-10-20).
  console.error(
    `\n[negative-control] FAIL — ${relSpec}: none of its ${constants.length} reference(s) could be ` +
      'broken, so nothing was measured.\n',
  );
  process.exit(1);
}

console.log('\n[negative-control] OK — every expectation, broken on purpose, was caught.\n');
