import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // scripts/ are the template's own command runners, not code the agent writes. The output folders
    // are .gitignore's: eslint's flat config does not read .gitignore (prettier does), so a generated
    // allure-report/ (minified JS) failed `npm run check`.
    ignores: [
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
      'blob-report/**',
      'allure-results/**',
      'allure-report/**',
      '.playwright/**',
      'playwright/.auth/**',
      'scripts/**',
      'eslint.config.mjs',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // A missing `await` on a Playwright call or expect is the commonest silent false pass.
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    // Assertions belong in the specs: a page object offers locators and actions only.
    files: ['tests/pages/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['expect'],
              message: 'No expect in a page object: assert in the spec.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression:matches([callee.name='expect'], [callee.object.name='expect'])",
          message: 'No expect in a page object: assert in the spec.',
        },
      ],
    },
  },
);
