#!/usr/bin/env node
'use strict';
// npm run t -- <spec> [--grep <text>]: run one spec (retries 0, one worker) and summarise.

const lib = require('./lib.cjs');

const USAGE = 'usage: npm run t -- <spec> [--grep <text>]';

async function main() {
  lib.loadEnv();
  const empty = { passed: 0, failed: 0, skipped: 0, failures: [] };
  const args = lib.parseArgs({ grep: { type: 'string' } });
  if (args.error) return lib.finish(`${args.error}\n${USAGE}`, empty, 2);
  const grep = args.values.grep;
  const specArg = args.positionals[0];
  const spec = lib.specPath(specArg);
  if (!spec)
    return lib.finish(
      `${specArg ? `no such spec: ${specArg}` : 'no spec given'}\n${USAGE}`,
      empty,
      2,
    );
  const problem = await lib.baseUrlProblem();
  if (problem) return lib.finish(problem, empty, 2);

  const run = lib.runPlaywright([spec, ...(grep ? ['--grep', grep] : [])]);
  if (!run.report) {
    const why = run.error
      ? run.error.code || run.error.message
      : lib.stripAnsi(run.output).slice(-1200);
    return lib.finish(`Playwright did not produce a report:\n${why}`, empty, 2);
  }
  const result = summarise(run.report);
  const ok = result.json.failed === 0 && result.json.passed > 0;
  lib.finish(result.text, result.json, ok ? 0 : 1);
}

function summarise(report) {
  const tests = lib.testsOf(report);
  const lines = [];
  const failures = [];
  let passed = 0;
  let skipped = 0;
  for (const test of tests) {
    const last = test.results[test.results.length - 1];
    if (test.status === 'skipped') {
      skipped++;
      lines.push(`  -  ${test.title}`);
    } else if (test.status === 'expected') {
      passed++;
      lines.push(`  ok ${test.title} (${((last?.duration ?? 0) / 1000).toFixed(1)}s)`);
    } else {
      const err = lib.firstError(last, test);
      failures.push({ title: test.title, ...err });
      lines.push(`  X  ${test.title}`);
    }
  }
  // Errors outside any test: a spec that does not compile, an import that fails.
  for (const error of report.errors ?? []) {
    const err = lib.firstError({ error }, { file: '', line: 0 });
    failures.push({ title: '(load error)', ...err });
  }
  const head = tests.length === 0 && failures.length === 0 ? 'No tests matched.\n' : '';
  const detail = failures.map(
    (f) => `\nFAILED ${f.title}\n  at ${f.file}:${f.line}\n  ${f.message.replace(/\n/g, '\n  ')}`,
  );
  const text = `${head}${lines.join('\n')}\n\n${passed} passed, ${failures.length} failed, ${skipped} skipped${detail.join('\n')}`;
  return { text, json: { passed, failed: failures.length, skipped, failures } };
}

main();
