#!/usr/bin/env node
'use strict';
// npm run check runs this: every test carries the suites (@smoke, @sanity, @regression) its feature
// file puts its scenario in, so `npm run test:smoke` and the like select it. A suite counts when it
// is in the scenario's block of the spec (from its `// scenario-slug:` line to the next one) or in a
// `test.describe` tag array, which every test of the describe inherits; comments never count.
// Exit 0 when every scenario's test carries its suites, 1 when not.

const fs = require('node:fs');
const path = require('node:path');
const { ROOT, listFilesRecursive, rel } = require('./lib.cjs');

const SUITES = ['@smoke', '@sanity', '@regression'];
const COMMENTS = /\/\*[\s\S]*?\*\/|(^|[\s;])\/\/[^\n]*/g;

const stripComments = (text) => text.replace(COMMENTS, (_m, lead) => lead ?? '');
const hasTag = (code, tag) => new RegExp(`(^|['"\`\\s])${tag}(?![\\w-])`).test(code);
const slugify = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

/** Tags in the option objects of the file's `test.describe` calls. */
function describeTags(code) {
  const tags = new Set();
  for (const m of code.matchAll(/test\.describe(?:\.\w+)?\(/g)) {
    const arrow = code.indexOf('=>', m.index);
    const head = code.slice(m.index, arrow === -1 ? undefined : arrow);
    for (const arr of head.matchAll(/tag:\s*\[([^\]]*)\]/g)) {
      for (const t of arr[1].matchAll(/['"`](@[\w:-]+)['"`]/g)) tags.add(t[1]);
    }
  }
  return tags;
}

/** The spec text from `// scenario-slug: <slug>` to the next scenario-slug line, or null. */
function scenarioBlock(text, slug) {
  const escaped = slug.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
  const found = new RegExp(`^[ \\t]*//\\s*scenario-slug:\\s*${escaped}\\s*$`, 'm').exec(text);
  if (!found) return null;
  const rest = text.slice(found.index + found[0].length);
  const next = /^[ \t]*\/\/\s*scenario-slug:/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

/** Each scenario of a feature file: its slug, title and tags (the Feature's and its own). */
function scenariosOf(file) {
  const featureSlug = slugify(path.basename(file, '.feature'));
  const found = [];
  let featureTags = [];
  let pending = [];
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('@')) {
      pending = pending.concat(line.split(/\s+/).filter(Boolean));
    } else if (line.startsWith('Feature:')) {
      [featureTags, pending] = [pending, []];
    } else if (line.startsWith('Examples:') || line.startsWith('Scenarios:')) {
      pending = []; // tags above an Examples table are the table's, not the next scenario's
    } else {
      const m = line.match(/^Scenario(?: Outline)?:\s*(.+)$/);
      if (!m) continue;
      const title = m[1].trim();
      found.push({
        slug: `${featureSlug}__${slugify(title)}`,
        title,
        tags: [...featureTags, ...pending],
      });
      pending = [];
    }
  }
  return found;
}

const specs = listFilesRecursive(path.join(ROOT, 'tests', 'e2e'), '.spec.ts').map((file) => ({
  file,
  text: fs.readFileSync(file, 'utf8'),
}));
const problems = [];
let checked = 0;
for (const feature of listFilesRecursive(path.join(ROOT, 'features'), '.feature')) {
  for (const s of scenariosOf(feature)) {
    const wanted = SUITES.filter((tag) => s.tags.includes(tag));
    for (const spec of specs) {
      const block = wanted.length ? scenarioBlock(spec.text, s.slug) : null;
      if (block == null) continue;
      checked += 1;
      const onDescribe = describeTags(stripComments(spec.text));
      const missing = wanted.filter((t) => !onDescribe.has(t) && !hasTag(stripComments(block), t));
      if (missing.length) {
        problems.push(
          `${rel(spec.file)}: "${s.title}" (${s.slug}) is in ${missing.join(', ')} in ` +
            `${rel(feature)}, but its test does not carry ${missing.length > 1 ? 'them' : 'it'}.`,
        );
      }
    }
  }
}

if (problems.length) {
  console.error('\n[suite tags] Tests missing the suites their feature file puts them in:');
  for (const p of problems) console.error(`  ✗ ${p}`);
  console.error(
    '\nAdd each one where the feature file has it: a suite on the Feature tag line goes in the ' +
      "test.describe `tag:` array; one on a Scenario tag line goes in that scenario's test as " +
      "test('<title>', { tag: ['@smoke'] }, async (...) => { ... }) or at the end of its title.",
  );
  process.exit(1);
}
console.log(`[suite tags] OK — ${checked} tagged scenario(s) carry their feature's suites.`);
