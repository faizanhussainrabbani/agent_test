#!/usr/bin/env node
'use strict';
// npm run stability -- <spec…> [--n 5] [--workers 1]: run the specs n times over (--repeat-each),
// retries 0. "passed" counts the repeats in which every test passed.

const lib = require('./lib.cjs');

const USAGE = 'usage: npm run stability -- <spec…> [--n 5] [--workers 1]';

async function main() {
  lib.loadEnv();
  const args = lib.parseArgs({
    n: { type: 'string', default: '5' },
    workers: { type: 'string', default: '1' },
  });
  const n = Number(args.values?.n);
  const workers = Number(args.values?.workers);
  const empty = { runs: Number.isInteger(n) ? n : 0, passed: 0, flaky: [] };
  if (args.error) return lib.finish(`${args.error}\n${USAGE}`, empty, 2);
  if (![n, workers].every((v) => Number.isInteger(v) && v > 0))
    return lib.finish(`--n and --workers take a positive whole number\n${USAGE}`, empty, 2);
  const specs = args.positionals.map(lib.specPath);
  if (!specs.length || specs.includes(null)) {
    const missing = args.positionals.filter((a) => !lib.specPath(a));
    const why = missing.length ? `no such spec: ${missing.join(', ')}` : 'no spec given';
    return lib.finish(`${why}\n${USAGE}`, empty, 2);
  }
  const problem = await lib.baseUrlProblem();
  if (problem) return lib.finish(problem, empty, 2);

  process.stderr.write(`[stability] running ${specs.join(', ')} ${n} times over\n`);
  const run = lib.runPlaywright([...specs, `--repeat-each=${n}`], { timeout: 1_800_000, workers });
  if (!run.report) {
    const why = run.error
      ? run.error.code || run.error.message
      : lib.stripAnsi(run.output).slice(-1200);
    return lib.finish(`Playwright did not produce a report:\n${why}`, empty, 2);
  }

  // Each repeat is its own test entry; the JSON reporter tags each one with repeatEachIndex.
  const tests = lib.testsOf(run.report);
  const failedRepeats = new Set();
  const failures = new Map(); // title -> { count, first error }
  for (const test of tests) {
    if (test.status === 'expected' || test.status === 'skipped') continue;
    const last = test.results[test.results.length - 1];
    failedRepeats.add(test.repeatEachIndex);
    const seen = failures.get(test.title) ?? { count: 0, error: lib.firstError(last, test) };
    seen.count++;
    failures.set(test.title, seen);
  }
  const loadErrors = run.report.errors ?? [];
  const passed = tests.length === 0 || loadErrors.length ? 0 : n - failedRepeats.size;
  const lines = [`${passed}/${n} repeats passed (${tests.length / n || 0} test(s) per repeat)`];
  for (const [title, { count, error }] of failures) {
    lines.push(
      `\nFAILED ${count}/${n}: ${title}\n  at ${error.file}:${error.line}\n  ${error.message.replace(/\n/g, '\n  ')}`,
    );
  }
  for (const error of loadErrors) {
    const e = lib.firstError({ error }, { file: '', line: 0 });
    lines.push(`\nLOAD ERROR at ${e.file}:${e.line}\n  ${e.message}`);
  }
  if (tests.length === 0 && loadErrors.length === 0) lines.push('No tests found in the specs.');
  lib.finish(
    lines.join('\n'),
    { runs: n, passed, flaky: [...failures.keys()] },
    passed === n ? 0 : 1,
  );
}

main();
