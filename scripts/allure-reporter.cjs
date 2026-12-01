'use strict';
// The Allure reporter, with labels taken from each test's tags (the spec and page-object code carry no
// Allure calls): `@severity:<level>` sets the severity (untagged: normal) and the nearest
// test.describe title is the feature. The tags themselves become Allure tag labels on their own.

const fs = require('node:fs');
const path = require('node:path');
const { AllureReporter } = require('allure-playwright');

const LEVELS = ['blocker', 'critical', 'normal', 'minor', 'trivial'];
const DEFAULT_LEVEL = 'normal';

// The platform's verdicts on the tests that are not plain passes: `.agnostic/test-status.json`,
// {"<spec file>::<describe > title>": {status, tag, summary}} (tag: `site-error`, `parity`,
// `failing-test`, `unclear`; a status with no tag, like `failed`, is its own label).
// Any trouble reading it means no labels.
function loadStatuses(file = path.join(process.cwd(), '.agnostic', 'test-status.json')) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

// Same key as the diagnostics reporter's: workspace-relative file with forward slashes, then the
// title path without root, project and file.
function statusAnnotations(test, statuses) {
  try {
    const file = path.relative(process.cwd(), test.location.file).split(path.sep).join('/');
    const hit = statuses[`${file}::${test.titlePath().slice(3).join(' > ')}`];
    if (!hit?.status || hit.status === 'passed') return [];
    const label = String(hit.tag ?? hit.status);
    return [
      { type: 'allure.label.tag', description: label },
      { type: 'description', description: `${label}: ${hit.summary ?? ''}`.trim() },
    ];
  } catch {
    return [];
  }
}

class TagLabelReporter extends AllureReporter {
  statuses = loadStatuses();

  onTestBegin(test) {
    // A retry begins the same test again; its annotations are already there.
    if (!test.annotations.some((a) => a.type === 'allure.label.severity')) {
      const tagged = test.tags
        .map((t) => /^@severity:(\w+)$/.exec(t)?.[1])
        .find((l) => LEVELS.includes(l));
      test.annotations.push({
        type: 'allure.label.severity',
        description: tagged ?? DEFAULT_LEVEL,
      });
      if (test.parent.type === 'describe') {
        test.annotations.push({ type: 'allure.label.feature', description: test.parent.title });
      }
      test.annotations.push(...statusAnnotations(test, this.statuses));
    }
    super.onTestBegin(test);
  }
}

module.exports = TagLabelReporter;
module.exports.statusAnnotations = statusAnnotations;
module.exports.loadStatuses = loadStatuses;
