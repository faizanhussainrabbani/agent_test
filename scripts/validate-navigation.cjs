#!/usr/bin/env node
'use strict';
// npm run check runs this (NAV-ONCE): a page a spec's `test.beforeEach` already opens is not opened
// again inside a test. Loading it twice doubles every test's slowest step and, on a slow site, its
// chance of timing out. A test that must reload on purpose says why with a `// NAV-ONCE: <why>`
// comment on that line. Exit 0 when no test re-opens its beforeEach page, 1 when one does.

const fs = require('node:fs');
const path = require('node:path');
const { ROOT, listFilesRecursive, blockAt } = require('./lib.cjs');

const E2E_DIR = path.join(ROOT, 'tests', 'e2e');
const GOTO = /\b([A-Za-z_$][\w$]*)\s*\.\s*goto\s*\(/g;
const lineOf = (source, index) => source.slice(0, index).split('\n').length;

/** The page objects each `test.beforeEach` of the file opens with `<name>.goto(`. */
function openedInBeforeEach(source) {
  // shortcut: names from every beforeEach in the file count for every test, nested describes
  // included; scope them per describe if two describes reuse one variable for different pages.
  const opened = new Set();
  for (const m of source.matchAll(/\btest\s*\.\s*beforeEach\s*\(/g)) {
    const arrow = source.indexOf('=>', m.index);
    const block = arrow < 0 ? null : blockAt(source, arrow + 2);
    for (const g of block ? block.body.matchAll(GOTO) : []) opened.add(g[1]);
  }
  return opened;
}

function findingsFor(source, rel) {
  const opened = openedInBeforeEach(source);
  if (opened.size === 0) return [];
  const found = [];
  const testRe = /\btest\s*\(\s*(['"`])([\s\S]*?)\1\s*,/g;
  let t;
  while ((t = testRe.exec(source)) !== null) {
    const arrow = source.indexOf('=>', t.index + t[0].length);
    const block = arrow < 0 ? null : blockAt(source, arrow + 2);
    if (!block) continue;
    const bodyAt = source.indexOf(block.body, arrow);
    for (const g of block.body.matchAll(GOTO)) {
      if (!opened.has(g[1])) continue;
      const at = bodyAt + g.index;
      const lineEnd = source.indexOf('\n', at);
      if (/\/\/\s*NAV-ONCE:/.test(source.slice(at, lineEnd < 0 ? undefined : lineEnd))) continue;
      found.push({
        file: rel,
        line: lineOf(source, at),
        what: `"${t[2].replace(/\s+/g, ' ').trim()}" opens ${g[1]} again; test.beforeEach already did`,
      });
    }
  }
  return found;
}

module.exports = { findingsFor };

if (require.main === module) {
  const findings = [];
  for (const file of listFilesRecursive(E2E_DIR, '.ts')) {
    if (!file.endsWith('.spec.ts')) continue;
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    findings.push(...findingsFor(fs.readFileSync(file, 'utf8'), rel));
  }
  if (findings.length > 0) {
    console.error(
      `\n[navigation] FAIL: ${findings.length} page load(s) repeat test.beforeEach (NAV-ONCE):\n`,
    );
    for (const f of findings) console.error(`  ✗ ${f.file}:${f.line}  ${f.what}`);
    console.error(
      '\nDrop the second goto(): the test starts on the page beforeEach opened. To reach another page,\n' +
        'click through as a user would. A deliberate reload keeps its goto() with `// NAV-ONCE: <why>`.\n',
    );
    process.exit(1);
  }
  console.log('[navigation] OK: no test re-opens the page its beforeEach opened.');
}
