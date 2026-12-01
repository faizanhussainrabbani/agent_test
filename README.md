# agent_test — automated Playwright E2E tests

This repository contains automatically generated Playwright end-to-end tests.

## Running the tests

```bash
npm install
npx playwright install --with-deps
npx playwright test
```

The tests read these environment variables; set the ones your target needs (a `.env` file
at the repository root is loaded):

- `ALLOW_INSECURE_TLS`
- `API_BASE_URL`
- `BASE_URL`
- `CI`
- `CLEAN_TEST_DATA`
- `ENV`
- `HEAL_SESSION_DIR`
- `LOG_LEVEL`
- `PERSONA`
- `PERSONA_SESSION_TTL_MINUTES`
- `QTM_SKIP_HTML_REPORT`
- `SYNAPSE_SKIP_FAILURE_INGEST`
- `TENANT`
- `TENANT_`

Feature specifications live under `docs/test-scenarios/features/`; tests under `tests/`.
