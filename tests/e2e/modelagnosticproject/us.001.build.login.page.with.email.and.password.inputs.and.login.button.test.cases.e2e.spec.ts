import { expect, test } from '@playwright/test';
import { MESSAGES } from '@data/messages';
import {
  uniqueIncorrectPassword,
  uniqueMalformedEmail,
  uniqueNonEmptyPassword,
  uniqueNonexistentEmail,
  uniqueValidEmail,
} from '@data/factories/login';
import { LoginPage } from '@pages/modelagnosticproject/us.001.build.login.page.with.email.and.password.inputs.and.login.button.test.cases.page';

const urlEndingWith = (path: string): RegExp => new RegExp(`${path}$`);

test.describe('Build Login Page With Email And Password Inputs And Login Button', () => {
  let login: LoginPage;

  test.beforeEach(async ({ page }) => {
    // Given the user is on the login page
    login = new LoginPage(page);
    await login.goto();
    await expect(login.loginButton).toBeVisible();
  });

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__log-in-with-valid-accounttype-credentials
  const validLogins: {
    accountType: string;
    email: string;
    password: string;
    destination: string;
    signedInEvidence: string;
    persona: string;
    path: string;
    evidence: (login: LoginPage) => Promise<void>;
  }[] = [
    {
      accountType: 'customer',
      email: '{{existingCustomerEmailAddress}}',
      password: '{{existingCustomerPassword}}',
      destination: 'My Account',
      signedInEvidence: 'the page header displays "{{existingCustomerName}}"',
      persona: 'customer',
      path: MESSAGES.LOGIN.MY_ACCOUNT_PATH,
      evidence: async (page) => {
        await expect(page.myAccountHeading).toBeVisible();
        await expect(page.headerName(MESSAGES.LOGIN.CUSTOMER_NAME)).toBeVisible();
      },
    },
    {
      accountType: 'administrator',
      email: '{{existingAdministratorEmailAddress}}',
      password: '{{existingAdministratorPassword}}',
      destination: 'admin dashboard',
      signedInEvidence: 'the "admin dashboard" page is displayed',
      persona: 'administrator',
      path: MESSAGES.LOGIN.ADMIN_DASHBOARD_PATH,
      // the dashboard's own text was not explorable: the signed-in header is checked after the URL
      evidence: async (page) => {
        await expect(page.signInLink).toHaveCount(0);
      },
    },
  ];
  for (const e of validLogins) {
    test(
      `Log in with valid ${e.accountType} credentials | ${e.email} | ${e.password} | ${e.destination} | ${e.signedInEvidence}`,
      { tag: ['@regression', '@US-001', '@P1'] },
      async ({ page }) => {
        // When
        await login.enterEmailOf(e.persona);
        await login.enterPasswordOf(e.persona);
        await login.clickLoginAndWaitForResponse();

        // Then
        await expect(page).toHaveURL(urlEndingWith(e.path));
        await e.evidence(login);
      },
    );
  }

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__show-email-validation-when-login-is-attempted-with-empty-fields
  test(
    'Show email validation when login is attempted with empty fields',
    { tag: ['@regression', '@US-001', '@P1'] },
    async () => {
      // When
      await login.clickLogin();

      // Then
      await expect(login.emailRequired).toBeVisible();
    },
  );

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__show-password-validation-when-login-is-attempted-without-a-password
  test(
    'Show password validation when login is attempted without a password',
    { tag: ['@regression', '@US-001', '@P1'] },
    async () => {
      // When
      await login.enterEmail(uniqueValidEmail());
      await login.clickLogin();

      // Then
      await expect(login.passwordRequired).toBeVisible();
    },
  );

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__show-invalid-credentials-error-for-case
  const invalidLogins: {
    case: string;
    email: string;
    password: string;
    newEmail: () => string;
    newPassword: () => string;
  }[] = [
    {
      case: 'an email with no account',
      email: '{{nonexistentAccountEmailAddress}}',
      password: '{{nonEmptyPassword}}',
      newEmail: uniqueNonexistentEmail,
      newPassword: uniqueNonEmptyPassword,
    },
    {
      case: 'a valid email format attempt',
      email: '{{nonexistentAccountEmailAddress}}',
      password: '{{incorrectPassword}}',
      newEmail: uniqueNonexistentEmail,
      newPassword: uniqueIncorrectPassword,
    },
  ];
  for (const e of invalidLogins) {
    test(
      `Show invalid credentials error for ${e.case} | ${e.email} | ${e.password}`,
      { tag: ['@regression', '@US-001', '@P1'] },
      async ({ page }) => {
        // When
        await login.enterEmail(e.newEmail());
        await login.enterPassword(e.newPassword());
        await login.clickLoginAndWaitForResponse();

        // Then
        await expect(login.invalidCredentialsError).toBeVisible();
        await expect(page).toHaveURL(urlEndingWith(MESSAGES.LOGIN.LOGIN_PATH));
      },
    );
  }

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__required-account-links-are-visible-on-the-login-page
  test(
    'Required account links are visible on the login page',
    { tag: ['@regression', '@US-001', '@P1'] },
    async () => {
      // When the user views the login page
      // Then
      await expect(login.googleButton).toBeVisible();
      await expect(login.registerLink).toBeVisible();
      await expect(login.registerLink).toHaveAttribute('href', MESSAGES.LOGIN.REGISTER_HREF);
      await expect(login.forgotPasswordLink).toBeVisible();
      await expect(login.forgotPasswordLink).toHaveAttribute('href', MESSAGES.LOGIN.FORGOT_HREF);
    },
  );

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__required-login-form-controls-are-visible
  test(
    'Required login form controls are visible',
    { tag: ['@regression', '@US-001', '@P1'] },
    async () => {
      // When the user views the login form
      // Then
      await expect(login.emailInput).toBeVisible();
      await expect(login.passwordInput).toBeVisible();
      await expect(login.loginButton).toBeVisible();
    },
  );

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__register-your-account-link-redirects-to-registration-page
  test(
    'Register your account link redirects to registration page',
    { tag: ['@regression', '@US-001', '@P1'] },
    async ({ page }) => {
      // When
      await login.registerLink.click();

      // Then
      await expect(page).toHaveURL(urlEndingWith(MESSAGES.LOGIN.REGISTER_HREF));
      await expect(login.registrationHeading).toBeVisible();
    },
  );

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__login-attempt-with-malformed-email-format-is-rejected
  test(
    'Login attempt with malformed email format is rejected',
    { tag: ['@regression', '@US-001'] },
    async ({ page }) => {
      // When
      await login.enterEmail(uniqueMalformedEmail());
      await login.enterPassword(uniqueNonEmptyPassword());
      await login.clickLogin();

      // Then
      // LOC-NTH: the page may show both messages at once; either satisfies the step
      await expect(login.emailInvalid.or(login.invalidCredentialsError).first()).toBeVisible();
      await expect(page).toHaveURL(urlEndingWith(MESSAGES.LOGIN.LOGIN_PATH));
    },
  );

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__both-empty-login-fields-show-both-validation-messages
  test(
    'Both empty login fields show both validation messages',
    { tag: ['@regression', '@US-001', '@P1'] },
    async () => {
      // When
      await login.clickLogin();

      // Then
      await expect(login.emailRequired).toBeVisible();
      await expect(login.passwordRequired).toBeVisible();
    },
  );

  // scenario-slug: us-001-build-login-page-with-email-and-password-inputs-and-login-button-test-cases__sign-out-ends-the-authenticated-customer-session
  test(
    'Sign out ends the authenticated customer session',
    { tag: ['@regression', '@US-001', '@P1'] },
    async ({ page }) => {
      // When
      await login.enterEmailOf('customer');
      await login.enterPasswordOf('customer');
      await login.clickLoginAndWaitForResponse();

      // Then
      await expect(page).toHaveURL(urlEndingWith(MESSAGES.LOGIN.MY_ACCOUNT_PATH));
      await expect(login.myAccountHeading).toBeVisible();
      await expect(login.headerName(MESSAGES.LOGIN.CUSTOMER_NAME)).toBeVisible();

      // When
      await login.openHeaderMenu(MESSAGES.LOGIN.CUSTOMER_NAME);
      await login.clickSignOut();

      // Then
      await expect(login.signInLink).toBeVisible();
      await expect(login.headerName(MESSAGES.LOGIN.CUSTOMER_NAME)).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`^https://[^/]+(${MESSAGES.LOGIN.LOGIN_PATH})?/?$`));
    },
  );
});
