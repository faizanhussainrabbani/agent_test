'use strict';
// npm run check runs this: file and folder names (page objects *.page.ts, specs *.e2e.spec.ts,
// other TypeScript and folders kebab-case). Exit 0 when every name follows the rules, 1 when not.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.playwright',
  'playwright-report',
  'test-results',
  'blob-report',
  'allure-results',
  'allure-report',
]);

/** Root-level files allowed with non-kebab names (tooling). */
const ALLOW_ROOT_FILES = new Set([
  'playwright.config.ts',
  'eslint.config.mjs',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  '.prettierrc.json',
  '.prettierignore',
  '.gitignore',
  '.env.example',
  'README.md',
]);

const KEBAB_TS = /^[a-z0-9]+(-[a-z0-9]+)*\.ts$/;
const DOT_PAGE = /^[a-z0-9]+(\.[a-z0-9]+)*\.page\.ts$/;
const DOT_E2E_SPEC = /^[a-z0-9]+(\.[a-z0-9]+)*\.e2e\.spec\.ts$/;
const DOT_HELPER = /^[a-z0-9]+(\.[a-z0-9]+)*\.(helper|test|fixture|setup)\.ts$/;

const KEBAB_DIR = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function rel(fromRoot) {
  return path.relative(ROOT, fromRoot).split(path.sep).join('/');
}

/**
 * Report one problem. The `✗ <path>: <rule>` line comes first because it is the line
 * a summary keeps, so it names the file.
 */
function fail(msg, where, rule) {
  const headline = where && rule ? `✗ ${where}: ${rule}\n` : '';
  console.error(`\n[naming] A file or folder name breaks the naming rules.\n${headline}${msg}\n`);
  process.exitCode = 1;
}

/** What is wrong with a file's name, or null. `r` is its path relative to the repository root. */
function fileNameProblem(r) {
  const base = path.posix.basename(r);
  if (r.split('/').length === 1 && ALLOW_ROOT_FILES.has(base)) {
    return null;
  }
  if (base.endsWith('.page.ts')) {
    if (DOT_PAGE.test(base)) return null;
    return {
      rule: 'Page object files must use dot-separated names ending in .page.ts.',
      example: 'library.loans.page.ts',
    };
  }
  if (base.endsWith('.spec.ts')) {
    if (!base.endsWith('.e2e.spec.ts')) {
      return {
        rule: 'E2E spec files must use dot-separated names ending in .e2e.spec.ts (not plain .spec.ts).',
        example: 'library.loans.e2e.spec.ts',
      };
    }
    if (!DOT_E2E_SPEC.test(base)) {
      return {
        rule: 'E2E spec file names must be dot-separated (lowercase segments joined by dots).',
        example: 'library.loans.e2e.spec.ts',
      };
    }
    return null;
  }
  if (base.endsWith('.ts') && DOT_HELPER.test(base)) {
    return null;
  }
  if (base.endsWith('.ts') && !KEBAB_TS.test(base)) {
    return {
      rule: 'TypeScript files (other than page objects and e2e specs) must use kebab-case.',
      example: 'file-helper.ts',
    };
  }
  return null;
}

module.exports = { fileNameProblem };
if (require.main !== module) return;

function checkDirName(name, fullPath) {
  if (!KEBAB_DIR.test(name)) {
    fail(
      `Folder names must be kebab-case (lowercase, words separated by hyphens).\n` +
        `  Problem: "${name}"\n` +
        `  Path: ${rel(fullPath)}\n` +
        `  Example: test-data/`,
      rel(fullPath),
      'Folder names must be kebab-case.',
    );
  }
}

function checkFileName(filePath) {
  const r = rel(filePath);
  const problem = fileNameProblem(r);
  if (problem) {
    fail(
      `${problem.rule}\n` +
        `  Problem: "${path.basename(filePath)}"\n` +
        `  Path: ${r}\n` +
        `  Example: ${problem.example}`,
      r,
      problem.rule,
    );
  }
}

function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (IGNORE_DIRS.has(ent.name)) continue;
      if (!ent.name.startsWith('.')) {
        checkDirName(ent.name, full);
      }
      walk(full);
    } else if (ent.isFile()) {
      checkFileName(full);
    }
  }
}

walk(ROOT);

if (process.exitCode === 1) {
  console.error('Rename the files and folders above to follow the naming rules.');
}
