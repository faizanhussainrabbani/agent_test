/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-11-30
 * @updated   2026-11-30
 */

import { SignInPage } from './sign.in.page';
import { expect, resolvePageUrl } from '@core/base.page';

export class LoginPage extends SignInPage {
  private get errorAlert() {
    // No role or label on the banner; data-test is the only hook (testIdAttribute is data-testid)
    return this.byCss('[data-test="error"]');
  }

  private get dismissErrorButton() {
    return this.byRole('button', { name: 'Dismiss error', exact: true });
  }

  async enterUsername(value: string): Promise<void> {
    await this.usernameInput.fill(value);
  }

  async enterPassword(value: string): Promise<void> {
    await this.passwordInput.fill(value);
  }

  async clickLogin(): Promise<void> {
    await this.loginButton.click();
  }

  async dismissError(): Promise<void> {
    await this.dismissErrorButton.click();
  }

  async gotoInventoryDirectly(): Promise<void> {
    await this.page.goto(resolvePageUrl('inventory.html', this.config.app.baseUrl), {
      timeout: this.config.timeouts.navigationMs,
    });
  }

  async verifyErrorAlertText(expected: string): Promise<void> {
    await expect(this.errorAlert).toHaveText(expected, {
      timeout: this.config.timeouts.expectMs,
    });
  }

  async verifyDismissErrorOnAlert(): Promise<void> {
    await expect(this.dismissErrorButton).toBeVisible({
      timeout: this.config.timeouts.expectMs,
    });
  }

  async verifyNoErrorAlert(): Promise<void> {
    await expect(this.errorAlert).toHaveCount(0, { timeout: this.config.timeouts.expectMs });
  }

  async verifyNoDismissError(): Promise<void> {
    await expect(this.dismissErrorButton).toHaveCount(0, {
      timeout: this.config.timeouts.expectMs,
    });
  }

  async verifyLoginPageRemains(): Promise<void> {
    await expect(this.page).toHaveURL((url) => url.pathname === '/', {
      timeout: this.config.timeouts.expectMs,
    });
    await this.verifySignInDisplayed();
  }

  async verifyUsernameValue(expected: string): Promise<void> {
    await expect(this.usernameInput).toHaveValue(expected, {
      timeout: this.config.timeouts.expectMs,
    });
  }

  async verifyPasswordMasked(): Promise<void> {
    await expect(this.passwordInput).toHaveAttribute('type', 'password', {
      timeout: this.config.timeouts.expectMs,
    });
  }
}
