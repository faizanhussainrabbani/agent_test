/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-11-30
 * @updated   2026-11-30
 */

import type { Persona } from '../../src/support/tenant-context';
import { BasePage, expect, type Page } from '@core/base.page';
import { loadConfig } from '@core/config-loader';

export class SignInPage extends BasePage {
  protected readonly path = '';

  protected get usernameInput() {
    return this.byRole('textbox', { name: 'Username', exact: true });
  }

  protected get passwordInput() {
    return this.byRole('textbox', { name: 'Password', exact: true });
  }

  protected get loginButton() {
    return this.byRole('button', { name: 'Login', exact: true });
  }

  async signInAs(persona: Persona): Promise<void> {
    await this.goto();
    await this.usernameInput.fill(persona.userEmail ?? '');
    await this.passwordInput.fill(persona.password ?? '');
    await this.loginButton.click();
    // The first app page the plans visit after sign-in is the products page.
    await this.page.waitForURL(/\/inventory\.html/, {
      timeout: this.config.timeouts.navigationMs,
    });
  }

  async verifySignInDisplayed(): Promise<void> {
    await expect(this.loginButton).toBeVisible({ timeout: this.config.timeouts.expectMs });
    await expect(this.usernameInput).toBeVisible({ timeout: this.config.timeouts.expectMs });
    await expect(this.passwordInput).toBeVisible({ timeout: this.config.timeouts.expectMs });
  }
}

export async function signIn(page: Page, persona: Persona): Promise<void> {
  await new SignInPage(page, loadConfig()).signInAs(persona);
}
