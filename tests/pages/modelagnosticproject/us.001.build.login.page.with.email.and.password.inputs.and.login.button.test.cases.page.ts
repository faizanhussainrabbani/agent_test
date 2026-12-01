import type { Locator } from '@playwright/test';
import { MESSAGES } from '@data/messages';
import { credentialsFor } from '@support/auth';
import { BasePage } from '@pages/base.page';

const LOGIN_API_PATH = '/users/login';

export class LoginPage extends BasePage {
  protected readonly path = MESSAGES.LOGIN.LOGIN_PATH;

  get emailInput(): Locator {
    return this.byRole('textbox', { name: MESSAGES.LOGIN.EMAIL_LABEL });
  }

  get passwordInput(): Locator {
    return this.byLabel(MESSAGES.LOGIN.PASSWORD_LABEL);
  }

  get loginButton(): Locator {
    return this.byRole('button', { name: MESSAGES.LOGIN.LOGIN_BUTTON });
  }

  get googleButton(): Locator {
    return this.byRole('button', { name: MESSAGES.LOGIN.GOOGLE_BUTTON });
  }

  get registerLink(): Locator {
    return this.byRole('link', { name: MESSAGES.LOGIN.REGISTER_LINK });
  }

  get forgotPasswordLink(): Locator {
    return this.byRole('link', { name: MESSAGES.LOGIN.FORGOT_LINK });
  }

  /** The login form: the container of the fields and their messages (no role of its own). */
  get loginForm(): Locator {
    return this.byCss('form');
  }

  get emailRequired(): Locator {
    return this.loginForm.getByText(MESSAGES.LOGIN.EMAIL_REQUIRED);
  }

  get passwordRequired(): Locator {
    return this.loginForm.getByText(MESSAGES.LOGIN.PASSWORD_REQUIRED);
  }

  get emailInvalid(): Locator {
    return this.loginForm.getByText(MESSAGES.LOGIN.EMAIL_INVALID);
  }

  get invalidCredentialsError(): Locator {
    return this.loginForm.getByText(MESSAGES.LOGIN.INVALID_CREDENTIALS);
  }

  get registrationHeading(): Locator {
    return this.byRole('heading', { name: MESSAGES.LOGIN.REGISTRATION_HEADING });
  }

  get myAccountHeading(): Locator {
    return this.byRole('heading', { name: MESSAGES.LOGIN.MY_ACCOUNT_HEADING });
  }

  get mainMenu(): Locator {
    return this.byRole('menubar', { name: MESSAGES.LOGIN.MAIN_MENU });
  }

  get signInLink(): Locator {
    return this.mainMenu.getByRole('link', { name: MESSAGES.LOGIN.SIGN_IN_LINK });
  }

  get signOutLink(): Locator {
    return this.mainMenu.getByRole('link', { name: MESSAGES.LOGIN.SIGN_OUT_LINK });
  }

  headerName(name: string): Locator {
    return this.mainMenu.getByText(name, { exact: true });
  }

  async enterEmail(email: string): Promise<void> {
    await this.emailInput.fill(email);
  }

  async enterPassword(password: string): Promise<void> {
    await this.passwordInput.fill(password);
  }

  /** Types the email of a configured account (persona), read through the shared credentials helper. */
  async enterEmailOf(persona: string): Promise<void> {
    await this.emailInput.fill(credentialsFor(persona).email);
  }

  /** Types the password of a configured account (persona). */
  async enterPasswordOf(persona: string): Promise<void> {
    await this.passwordInput.fill(credentialsFor(persona).password);
  }

  /** For attempts the page rejects itself: no request is sent. */
  async clickLogin(): Promise<void> {
    await this.loginButton.click();
  }

  /** For attempts the server decides: waits for the login request's response. */
  async clickLoginAndWaitForResponse(): Promise<void> {
    const response = this.page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === LOGIN_API_PATH,
    );
    await this.loginButton.click();
    await response;
  }

  async openHeaderMenu(name: string): Promise<void> {
    await this.headerName(name).click();
  }

  async clickSignOut(): Promise<void> {
    await this.signOutLink.click();
  }
}
