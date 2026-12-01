# End-to-end tests

Playwright TypeScript tests, one per approved scenario. Each test traces back to its scenario in
`features/` through the `// scenario-slug:` comment above it.

## Install and run

```sh
npm ci
npx playwright install chromium
cp .env.example .env        # set BASE_URL, and the sign-in accounts if the site has a sign-in
npm test                    # every test; the HTML report is in playwright-report/
npm run test:smoke          # only the @smoke tests (also test:sanity, test:regression)
npm run report              # open the last HTML report
npm run allure               # build the Allure report from allure-results/ and open it (needs Node 22.18+, no Java)
```

`.env` is git-ignored: never commit it. The tests read it (or the same variables from the
environment, for example in CI); they never print a value. For a site whose certificate is not
trusted (self-signed), set `IGNORE_HTTPS_ERRORS=true`.

## Layout

| Path                                   | What                                                                 |
| -------------------------------------- | -------------------------------------------------------------------- |
| `features/<theme>/*.feature`           | the approved scenarios: what the tests check                         |
| `tests/e2e/<theme>/<name>.e2e.spec.ts` | the tests, one per scenario, with the assertions                     |
| `tests/pages/<theme>/<name>.page.ts`   | page objects: locators and actions, each extends `BasePage`          |
| `tests/pages/base.page.ts`             | `BasePage`: `goto()` and the `by*` locator helpers                   |
| `tests/support/auth.ts`                | `credentialsFor(persona)`: a sign-in account from the environment    |
| `tests/support/session.ts`             | `test` with saved sessions (`signedInAs`)                            |
| `data/messages.ts`                     | every text a test expects (`MESSAGES.<GROUP>.<KEY>`), one per line   |
| `data/factories/*.ts`                  | the data the tests create (and remove)                               |
| `scripts/*.cjs`                        | the checks below                                                     |
| `.env.example`                         | the settings: `BASE_URL` and each account's keys, without the values |

Import aliases: `@data/*`, `@pages/*`, `@support/*`.

## Accounts, saved sessions and one-time codes

- **Accounts:** the default account is `USER_EMAIL` / `USER_PASSWORD`; an account named
  `store-manager` is `PERSONA_STORE_MANAGER_EMAIL` / `_PASSWORD`, plus `_TOTP` for an account with
  a one-time code: the base32 secret an authenticator app is given. A scenario names its account
  with `@as:<name>`. Only `tests/support/auth.ts` reads these keys.
- **Signing in:** `tests/pages/<theme>/sign.in.page.ts` exports `signIn(page, persona)`. It types
  `credentialsFor(persona)`, then, for an account with a one-time code, `await oneTimeCode()`
  (RFC 6238: SHA-1, 6 digits, 30 s), and waits for the signed-in page.
- **Saved sessions:** a spec whose tests start signed in imports `test` from
  `tests/support/session.ts` and sets `test.use({ signedInAs: '<persona>' })`. The first test that
  needs an account signs it in with its theme's `signIn` and saves the session in `playwright/.auth/`
  (git-ignored: it holds live cookies); the account's other tests start from it. The next run
  reuses it for up to 30 minutes while its theme's `sign.in.page.ts` is unchanged; otherwise
  `tests/support/global-setup.ts` removes it and the run signs in again. Signing in has its own 3
  minutes, not the test's. Tests of signing in or out set no `signedInAs`: they start signed out and
  sign in themselves.
- **One-time codes:** many sites refuse a code twice, so each 30-second code is used once (marked in
  `playwright/.auth/used-codes/`), and a code with under 5 s left waits for the next. An account
  that signs in several times in one run (its session, sign-in tests) waits up to 30 s each time;
  the wait does not count against the test's timeout.

## Checks

The same checks run before the tests are delivered. Use `npm run -s …` to keep npm's own header out
of the output.

| Command                                              | What it proves                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run check`                                      | formatting, lint, types, file names, every test asserts, expected texts in `MESSAGES`, suite tags |
| `npm run format`                                     | formats every file (Prettier)                                                                     |
| `npm run t -- <spec> [--grep <text>]`                | runs one spec once and lists each failure with its file, line and message                         |
| `npm run stability -- <spec…> [--n 5] [--workers 1]` | runs the specs n times over and lists the tests that failed in any repeat                         |
| `npm run mutate -- <spec> [--focused] [--batched]`   | breaks each expected text in turn; the spec must fail for every one                               |
| `npm run gherkin -- <feature…>`                      | the feature files follow the writing rules                                                        |

- `t`, `stability` and `gherkin` print a summary of at most 2,000 characters, then one JSON line,
  and exit 0 (passed), 1 (failed) or 2 (bad arguments, or `BASE_URL` unset or unreachable).
- `mutate` (the mutation check) first runs the spec unchanged (it must pass), then once per value in
  `data/messages.ts` or a factory that the spec reaches, with that value replaced by text no page
  shows. It ends `N caught · M survived`; a survivor is an expectation no test really checks. Exit 0
  every value caught, 1 a survivor or nothing to break, 2 could not run, 3 the spec fails unchanged,
  4 some values got no verdict. `--focused` runs only the tests that reach the value, `--batched`
  breaks several values a run where no test reaches two. An interrupted run is repaired by the next
  one, or by `npm run mutate -- --repair-only`.
- Expected text stays out of assertions: text the site shows goes in `data/messages.ts`, data a test
  types in a factory. A deliberate exception carries `// expectation-literal: <why>` on its line.
- `gherkin` rules: one `Feature` per file; no empty steps or scenarios without steps; a `Given` states
  a precondition, so it holds no action verb (clicks, types, enters, …; quoted text is ignored).

## Tags

Every test carries its scenario's tags (the Feature's and its own), in `tag: [...]` or at the end of
its title; `@userReviewed` and `@automationReady` are approval state and need not be carried. Each
Scenario Outline example is its own test, with its values in the title.

- Suites: `npm run test:smoke`, `test:sanity`, `test:regression` run the `@smoke`, `@sanity`,
  `@regression` tests. To leave out the tests that change data, run
  `npx playwright test --grep-invert @data-change`.
- Allure: `npm test` also writes `allure-results/` (git-ignored). Its labels come from the tags, with
  no Allure code in the tests: `@severity:blocker|critical|normal|minor|trivial` sets the severity
  (untagged is `normal`), the `test.describe` title is the feature, and each tag is a tag label.
- `npm run check` also fails an `expect` in a page object (`tests/pages/`).

## Known limits

- A failure trace (`test-results/`) records what was typed, passwords included: keep trace files to
  yourself.
- The checks scrub passwords of 8 or more characters from their output; shorter ones collide with
  ordinary words and are not scrubbed (nothing prints them anyway).
