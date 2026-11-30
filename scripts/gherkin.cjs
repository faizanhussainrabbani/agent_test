#!/usr/bin/env node
'use strict';
// npm run gherkin -- <feature…>: parse with @cucumber/gherkin, then the house rules:
//   one Feature per file; no empty steps (or scenarios without steps); a Given (and the And/But
//   after it) states a precondition, so it holds none of the action verbs below.
// Tags, severity tags included, are optional.

const fs = require('node:fs');
const path = require('node:path');
const { AstBuilder, GherkinClassicTokenMatcher, Parser } = require('@cucumber/gherkin');
const { IdGenerator } = require('@cucumber/messages');
const lib = require('./lib.cjs');

// Present-tense UI actions; quoted text is ignored, so `Given the "Sign in" page` is fine.
const ACTION_VERBS =
  /\b(clicks?|taps?|types?|enters|fills?|submits?|press(?:es)?|selects?|chooses|drags?|uploads?|scrolls?|hovers?)\b/i;

function check(file) {
  const errors = [];
  const add = (line, message) => errors.push({ file: lib.rel(file), line, message });
  const text = fs.readFileSync(file, 'utf8');

  // Before parsing: these give clearer messages than the parser's "expected: …" list.
  const lines = text.split(/\r?\n/);
  const features = lines.flatMap((l, i) => (/^\s*Feature:/.test(l) ? [i + 1] : []));
  if (features.length > 1) {
    add(
      features[1],
      `only one Feature per file; a second Feature starts here (first at line ${features[0]})`,
    );
  }
  lines.forEach((l, i) => {
    if (/^\s*(Given|When|Then|And|But|\*)\s*$/.test(l))
      add(i + 1, `empty step: "${l.trim()}" has no text`);
  });
  if (errors.length) return errors;

  let doc;
  try {
    const parser = new Parser(
      new AstBuilder(IdGenerator.incrementing()),
      new GherkinClassicTokenMatcher(),
    );
    doc = parser.parse(text);
  } catch (e) {
    for (const err of e.errors ?? [e]) {
      add(
        err.location?.line ?? 0,
        `does not parse: ${String(err.message).replace(/^\(\d+:\d+\): /, '')}`,
      );
    }
    return errors;
  }
  if (!doc.feature) {
    add(1, 'no Feature: the file must hold exactly one "Feature:"');
    return errors;
  }

  const blocks = [];
  for (const child of doc.feature.children) {
    if (child.rule) blocks.push(...child.rule.children);
    else blocks.push(child);
  }
  for (const child of blocks) {
    const block = child.background ?? child.scenario;
    if (!block) continue;
    if (block.steps.length === 0)
      add(block.location.line, `${block.keyword.trim()} "${block.name}" has no steps`);
    let inGiven = false;
    for (const step of block.steps) {
      if (step.keywordType === 'Context') inGiven = true;
      else if (step.keywordType !== 'Conjunction') inGiven = false;
      if (!step.text.trim()) add(step.location.line, 'empty step');
      const unquoted = step.text.replace(/"[^"]*"|'[^']*'/g, '""');
      const verb = inGiven && unquoted.match(ACTION_VERBS);
      if (verb) {
        add(
          step.location.line,
          `a Given states a precondition, not an action ("${verb[1]}"); move it to a When: ${step.keyword.trim()} ${step.text}`,
        );
      }
    }
  }
  return errors;
}

function main() {
  const args = lib.parseArgs({});
  const files = args.positionals ?? [];
  if (args.error || files.length === 0) {
    return lib.finish(
      `${args.error ?? 'no feature given'}\nusage: npm run gherkin -- <feature…>`,
      { files: 0, errors: [] },
      2,
    );
  }
  const missing = files.filter((f) => !fs.existsSync(path.resolve(lib.ROOT, f)));
  if (missing.length)
    return lib.finish(
      `no such file: ${missing.join(', ')}`,
      { files: files.length, errors: [] },
      2,
    );

  const errors = files.flatMap((f) => check(path.resolve(lib.ROOT, f)));
  const summary = errors.length
    ? `${errors.length} problem(s) in ${new Set(errors.map((e) => e.file)).size} of ${files.length} file(s):\n` +
      errors.map((e) => `  ${e.file}:${e.line} ${e.message}`).join('\n')
    : `${files.length} feature file(s) ok`;
  lib.finish(summary, { files: files.length, errors }, errors.length ? 1 : 0);
}

main();
