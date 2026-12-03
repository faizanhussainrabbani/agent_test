/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-11-30
 * @updated   2026-11-30
 */
import { epic, feature, severity, step, story } from 'allure-js-commons';

import { MESSAGES } from '@data/messages';
import {
  buildInvalidPassword,
  buildInvalidUsername,
  buildNonexistentUsername,
  EXISTING_SHARED_PASSWORD,
  EXISTING_USERNAME,
} from '@data/factories/login-factory';
import { test } from '@core/base.test';
import { LoginPage } from '@pages/us.001.build.sign.in.page.with.username.password.fields.and.part1.page';

// scenario-slug: us-001-build-sign-in-page-with-username-password-fields-and-part1__login-page-shows-its-required-fields-without-an-error
test.describe('Swag Labs login', { tag: ['@login', '@high', '@regression'] }, () => {
  test.beforeEach(async () => {
    await epic('Login');
    await feature('Swag Labs login');
  });

  test('@high login page shows its required fields without an error', async ({
    page,
    config,
  }, testInfo) => {
    await story('Login page shows its required fields without an error');
    await severity('high');

    const loginPage = new LoginPage(page, config);

    try {
      await step('Given the user navigates to the login page', async () => {
        await loginPage.goto();
      });

      await step('Then the Swag Labs login page should be shown with its fields', async () => {
        await loginPage.verifySignInDisplayed();
      });

      await step('Then no error alert should be visible', async () => {
        await loginPage.verifyNoErrorAlert();
      });

      await step('Then no "Dismiss error" should be visible', async () => {
        await loginPage.verifyNoDismissError();
      });
    } finally {
      // intentional: captures Allure attachment per framework convention
      await testInfo.attach('screenshot', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });

  // scenario-slug: us-001-build-sign-in-page-with-username-password-fields-and-part1__direct-navigation-to-inventory-does-not-show-the-products-page
  test('@high direct navigation to inventory does not show the products page', async ({
    page,
    config,
  }, testInfo) => {
    await story('Direct navigation to inventory does not show the Products page');
    await severity('high');

    const loginPage = new LoginPage(page, config);

    try {
      await step('Given the user navigates to the login page', async () => {
        await loginPage.goto();
      });

      await step('Then the Swag Labs login page should be shown with its fields', async () => {
        await loginPage.verifySignInDisplayed();
      });

      await step('When the user navigates to the inventory page directly', async () => {
        await loginPage.gotoInventoryDirectly();
      });

      await step('Then the login page should remain shown', async () => {
        await loginPage.verifyLoginPageRemains();
      });
    } finally {
      // intentional: captures Allure attachment per framework convention
      await testInfo.attach('screenshot', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });

  // scenario-slug: us-001-build-sign-in-page-with-username-password-fields-and-part1__username-required-error-can-be-dismissed-without-leaving-the-login-page
  test('@high username-required error can be dismissed without leaving the login page', async ({
    page,
    config,
  }, testInfo) => {
    await story('Username-required error can be dismissed without leaving the login page');
    await severity('high');

    const loginPage = new LoginPage(page, config);

    try {
      await step('Given the user navigates to the login page', async () => {
        await loginPage.goto();
      });

      await step('Then the Swag Labs login page should be shown with its fields', async () => {
        await loginPage.verifySignInDisplayed();
      });

      await step('When the user clicks "Login"', async () => {
        await loginPage.clickLogin();
      });

      await step('Then the username-required alert should be visible', async () => {
        await loginPage.verifyErrorAlertText(MESSAGES.AUTH.USERNAME_REQUIRED);
      });

      await step('Then "Dismiss error" should be visible on the alert', async () => {
        await loginPage.verifyDismissErrorOnAlert();
      });

      await step('When the user clicks "Dismiss error"', async () => {
        await loginPage.dismissError();
      });

      await step('Then no error alert should be visible', async () => {
        await loginPage.verifyNoErrorAlert();
      });

      await step('Then the login page should remain shown', async () => {
        await loginPage.verifyLoginPageRemains();
      });
    } finally {
      // intentional: captures Allure attachment per framework convention
      await testInfo.attach('screenshot', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });

  // scenario-slug: us-001-build-sign-in-page-with-username-password-fields-and-part1__locked-out-user-scenario-starts-on-the-login-page
  test('@high locked-out user scenario starts on the login page', async ({
    page,
    config,
  }, testInfo) => {
    await story('Locked-out user scenario starts on the login page');
    await severity('high');

    const loginPage = new LoginPage(page, config);

    try {
      await step('Given the user navigates to the login page', async () => {
        await loginPage.goto();
      });

      await step('Then the Swag Labs login page should be shown with its fields', async () => {
        await loginPage.verifySignInDisplayed();
      });
    } finally {
      // intentional: captures Allure attachment per framework convention
      await testInfo.attach('screenshot', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });

  // scenario-slug: us-001-build-sign-in-page-with-username-password-fields-and-part1__required-field-login-errors-appear-with-a-dismiss-control
  test('@high required-field login errors appear with a dismiss control', async ({
    page,
    config,
  }, testInfo) => {
    await story('Required-field login errors appear with a dismiss control');
    await severity('high');

    const existingUsername = EXISTING_USERNAME;
    const invalidUsername = buildInvalidUsername();
    const invalidPassword = buildInvalidPassword();
    const loginPage = new LoginPage(page, config);

    try {
      await step('Given the user navigates to the login page', async () => {
        await loginPage.goto();
      });

      await step('Then the Swag Labs login page should be shown with its fields', async () => {
        await loginPage.verifySignInDisplayed();
      });

      await step('When the user clicks the "Login" button', async () => {
        await loginPage.clickLogin();
      });

      await step('Then the login page remains shown', async () => {
        await loginPage.verifyLoginPageRemains();
      });

      await step('Then the username-required alert is visible', async () => {
        await loginPage.verifyErrorAlertText(MESSAGES.AUTH.USERNAME_REQUIRED);
      });

      await step('Then the "Dismiss error" button is visible on the alert', async () => {
        await loginPage.verifyDismissErrorOnAlert();
      });

      await step('When the user clicks the "Dismiss error" button', async () => {
        await loginPage.dismissError();
      });

      await step('Then the alert message is no longer visible', async () => {
        await loginPage.verifyNoErrorAlert();
      });

      await step('Then the login fields are still visible', async () => {
        await loginPage.verifySignInDisplayed();
      });

      await step('When the user types the existing username', async () => {
        await loginPage.enterUsername(existingUsername);
      });

      await step('Then the "Username" textbox contains the existing username', async () => {
        await loginPage.verifyUsernameValue(existingUsername);
      });

      await step('When the user clicks the "Login" button without a password', async () => {
        await loginPage.clickLogin();
      });

      await step('Then the login page remains shown after the missing password', async () => {
        await loginPage.verifyLoginPageRemains();
      });

      await step('Then the password-required alert is visible', async () => {
        await loginPage.verifyErrorAlertText(MESSAGES.AUTH.PASSWORD_REQUIRED);
      });

      await step('Then the "Dismiss error" button is visible on the password alert', async () => {
        await loginPage.verifyDismissErrorOnAlert();
      });

      await step('When the user clicks the "Dismiss error" button again', async () => {
        await loginPage.dismissError();
      });

      await step('Then the password alert is no longer visible', async () => {
        await loginPage.verifyNoErrorAlert();
      });

      await step('Then the login fields are still visible after the second dismissal', async () => {
        await loginPage.verifySignInDisplayed();
      });

      await step('When the user replaces the username with the invalid username', async () => {
        await loginPage.enterUsername(invalidUsername);
      });

      await step('Then the "Username" textbox contains the invalid username', async () => {
        await loginPage.verifyUsernameValue(invalidUsername);
      });

      await step('When the user types the invalid password', async () => {
        await loginPage.enterPassword(invalidPassword);
      });

      await step('Then the "Password" textbox contains a masked password value', async () => {
        await loginPage.verifyPasswordMasked();
      });

      await step('When the user clicks the "Login" button with invalid credentials', async () => {
        await loginPage.clickLogin();
      });

      await step('Then the login page remains shown after invalid credentials', async () => {
        await loginPage.verifyLoginPageRemains();
      });

      await step('Then the credentials-mismatch alert is visible', async () => {
        await loginPage.verifyErrorAlertText(MESSAGES.AUTH.CREDENTIALS_MISMATCH);
      });

      await step('Then the "Dismiss error" button is visible on the mismatch alert', async () => {
        await loginPage.verifyDismissErrorOnAlert();
      });
    } finally {
      // intentional: captures Allure attachment per framework convention
      await testInfo.attach('screenshot', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });

  // scenario-slug: us-001-build-sign-in-page-with-username-password-fields-and-part1__login-with-invalid-credentials-shows-mismatch-error
  test('@high login with invalid credentials shows mismatch error', async ({
    page,
    config,
  }, testInfo) => {
    await story('Login with Invalid Credentials Shows Mismatch Error');
    await severity('high');

    const invalidUsername = buildInvalidUsername();
    const invalidPassword = buildInvalidPassword();
    const loginPage = new LoginPage(page, config);

    try {
      await step('Given the user navigates to the login page', async () => {
        await loginPage.goto();
      });

      await step('When the user enters the invalid username', async () => {
        await loginPage.enterUsername(invalidUsername);
      });

      await step('When the user enters the invalid password', async () => {
        await loginPage.enterPassword(invalidPassword);
      });

      await step('When the user clicks the Login button', async () => {
        await loginPage.clickLogin();
      });

      await step('Then the credentials-mismatch error is displayed', async () => {
        await loginPage.verifyErrorAlertText(MESSAGES.AUTH.CREDENTIALS_MISMATCH);
      });

      await step('Then a close button is present on the error message', async () => {
        await loginPage.verifyDismissErrorOnAlert();
      });
    } finally {
      // intentional: captures Allure attachment per framework convention
      await testInfo.attach('screenshot', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });

  // scenario-slug: us-001-build-sign-in-page-with-username-password-fields-and-part1__login-with-valid-password-but-invalid-username-shows-mismatch-error
  test('@high login with valid password but invalid username shows mismatch error', async ({
    page,
    config,
  }, testInfo) => {
    await story('Login with Valid Password but Invalid Username Shows Mismatch Error');
    await severity('high');

    const nonexistentUsername = buildNonexistentUsername();
    const existingSharedPassword = EXISTING_SHARED_PASSWORD;
    const loginPage = new LoginPage(page, config);

    try {
      await step('Given the user navigates to the login page', async () => {
        await loginPage.goto();
      });

      await step('When the user enters the nonexistent username', async () => {
        await loginPage.enterUsername(nonexistentUsername);
      });

      await step('When the user enters the shared password', async () => {
        await loginPage.enterPassword(existingSharedPassword);
      });

      await step('When the user clicks the Login button', async () => {
        await loginPage.clickLogin();
      });

      await step('Then the credentials-mismatch error is displayed', async () => {
        await loginPage.verifyErrorAlertText(MESSAGES.AUTH.CREDENTIALS_MISMATCH);
      });

      await step('Then a close button is present on the error message', async () => {
        await loginPage.verifyDismissErrorOnAlert();
      });

      await step('Then the user remains on the sign-in page', async () => {
        await loginPage.verifyLoginPageRemains();
      });
    } finally {
      // intentional: captures Allure attachment per framework convention
      await testInfo.attach('screenshot', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });
});
