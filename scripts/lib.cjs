'use strict';
// Shared by the command scripts: project root, .env, the output rule, Playwright runs.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const util = require('node:util');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MAX_SUMMARY = 2000;

function loadEnv() {
  try {
    process.loadEnvFile(path.join(ROOT, '.env'));
  } catch {
    // No .env: commands that need BASE_URL say so.
  }
}

/** Every login value from the environment, so output can be scrubbed of them. */
function secretValues() {
  return (
    Object.entries(process.env)
      // shortcut: passwords under 8 characters (e.g. "admin") are not scrubbed, since they collide
      // with ordinary words in titles; nothing here prints them anyway. Usernames are not secret.
      .filter(([k, v]) => /^(?:USER|PERSONA_.+)_(?:PASSWORD|TOTP)$/.test(k) && v && v.length >= 8)
      .map(([, v]) => v)
      .sort((a, b) => b.length - a.length)
  );
}

function redact(text) {
  let out = String(text);
  for (const v of secretValues()) out = out.split(v).join('***');
  return out;
}

/** The output rule: a summary of at most 2,000 characters, then one JSON line, then the exit code. */
function finish(summary, json, code) {
  let text = redact(summary).trimEnd();
  if (text.length > MAX_SUMMARY)
    text = `${text.slice(0, MAX_SUMMARY - 14).trimEnd()}\n… (truncated)`;
  process.stdout.write(`${text}\n${redact(JSON.stringify(json))}\n`);
  process.exitCode = code;
}

const stripAnsi = (s) => String(s ?? '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const rel = (file) => path.relative(ROOT, path.resolve(ROOT, file)).replace(/\\/g, '/');

/** Every file under `dir` whose name ends with `suffix`; none when `dir` does not exist. */
function listFilesRecursive(dir, suffix) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFilesRecursive(full, suffix);
    return entry.isFile() && entry.name.endsWith(suffix) ? [full] : [];
  });
}

/** Command-line options via node:util parseArgs; { values, positionals } or { error }. */
function parseArgs(options, argv = process.argv.slice(2)) {
  try {
    return util.parseArgs({ args: argv, options, allowPositionals: true, strict: true });
  } catch (e) {
    return { error: e.message };
  }
}

/** A spec argument as a workspace-relative path, or null when it does not exist. */
function specPath(arg) {
  if (!arg) return null;
  const abs = path.resolve(ROOT, arg);
  return fs.existsSync(abs) && fs.statSync(abs).isFile() ? rel(abs) : null;
}

/** Why BASE_URL cannot be used, or null when it answers. */
async function baseUrlProblem() {
  const url = process.env.BASE_URL;
  if (!url) return 'BASE_URL is not set in .env';
  try {
    await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'manual' });
    return null;
  } catch (e) {
    const code = e.cause?.code ?? e.name;
    // The server answered with a certificate the tests are told to accept (IGNORE_HTTPS_ERRORS).
    if (
      process.env.IGNORE_HTTPS_ERRORS === 'true' &&
      /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)
    )
      return null;
    return `cannot reach BASE_URL (${code})`;
  }
}

/**
 * Run `playwright test` with retries 0 and `workers` workers (one by default), collecting the JSON
 * report. Returns { status, error, report } where report is null if Playwright wrote none.
 */
function runPlaywright(args, { timeout = 900_000, workers = 1 } = {}) {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pw-')), 'report.json');
  const run = spawnSync(
    process.execPath,
    [
      require.resolve('@playwright/test/cli', { paths: [ROOT] }),
      'test',
      ...args,
      '--retries=0',
      `--workers=${workers}`,
      '--reporter=list,json',
    ],
    {
      cwd: ROOT,
      encoding: 'utf8',
      timeout,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: out, FORCE_COLOR: '0' },
    },
  );
  let report = null;
  try {
    report = JSON.parse(fs.readFileSync(out, 'utf8'));
  } catch {
    // Killed or crashed before writing the report.
  }
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
  return {
    status: run.status,
    error: run.error,
    signal: run.signal,
    report,
    output: run.stdout + run.stderr,
  };
}

/** Every test in a JSON report, flattened: { title, file, line, results }. */
function testsOf(report) {
  const found = [];
  // The JSON report has no repeat index. With --repeat-each (one project) the k-th time a test
  // appears, as a spec or as a test inside one, is repeat k.
  const seen = new Map();
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      const title = [...titles, spec.title].filter(Boolean).join(' › ');
      for (const test of spec.tests ?? []) {
        const key = `${spec.file}:${spec.line}:${title}`;
        const repeatEachIndex = seen.get(key) ?? 0;
        seen.set(key, repeatEachIndex + 1);
        found.push({
          title,
          file: spec.file,
          line: spec.line,
          status: test.status,
          results: test.results ?? [],
          repeatEachIndex,
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, [...titles, child.title]);
  };
  // The top-level suite title is the file name; leave it out of the test title.
  for (const suite of report?.suites ?? []) walk(suite, []);
  return found;
}

/** The first error of a result as { file, line, message } (message trimmed to a few lines). */
function firstError(result, fallback) {
  const error = result?.errors?.[0] ?? result?.error;
  const location = error?.location;
  const message = stripAnsi(error?.message ?? 'failed with no error message')
    .split('\n')
    .filter((l) => l.trim())
    .slice(0, 14)
    .join('\n');
  return {
    file: location ? rel(location.file) : fallback.file,
    line: location ? location.line : fallback.line,
    message: redact(message),
  };
}

/**
 * The body of the block starting at the first `{` at or after `from`, by brace matching.
 *
 * A brace counter rather than a parser because the repo carries no TypeScript AST dependency, and
 * the thing being counted — did this block reach an assertion — does not need one. Strings, template
 * literals and comments are skipped so a `{` inside them cannot unbalance the count.
 */
function blockAt(source, from) {
  const start = source.indexOf('{', from);
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '/' && source[i + 1] === '/') {
      i = source.indexOf('\n', i);
      if (i < 0) break;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i = source.indexOf('*/', i + 2) + 1;
      if (i < 1) break;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\\') i += 1;
        i += 1;
      }
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return { body: source.slice(start, i + 1), end: i };
    }
  }
  return null;
}

module.exports = {
  blockAt,
  ROOT,
  parseArgs,
  loadEnv,
  redact,
  finish,
  stripAnsi,
  rel,
  listFilesRecursive,
  specPath,
  baseUrlProblem,
  runPlaywright,
  testsOf,
  firstError,
};
