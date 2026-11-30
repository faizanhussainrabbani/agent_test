import type { Locator, Page } from '@playwright/test';

/**
 * What every page object shares. A page object extends this, sets `path`, adds locators (public
 * getters) and intent methods (`addTask(title)`), and reads expected texts from MESSAGES, never
 * literals. Assertions stay in the specs.
 */
export abstract class BasePage {
  /** Path under BASE_URL that opens this page, e.g. '/login'. */
  protected abstract readonly path: string;

  constructor(protected readonly page: Page) {}

  /**
   * Opens `path` (relative to BASE_URL, set in playwright.config.ts). Waits for the document, not for
   * every image and script ('load'), which heavy apps can take longer than the navigation timeout to
   * fire; the specs wait for the elements they check.
   */
  async goto(): Promise<void> {
    await this.page.goto(this.path, { waitUntil: 'domcontentloaded' });
  }

  protected byRole(
    role: Parameters<Page['getByRole']>[0],
    options?: Parameters<Page['getByRole']>[1],
  ): Locator {
    return this.page.getByRole(role, options);
  }

  protected byLabel(label: string | RegExp): Locator {
    return this.page.getByLabel(label);
  }

  protected byPlaceholder(
    text: string | RegExp,
    options?: Parameters<Page['getByPlaceholder']>[1],
  ): Locator {
    return this.page.getByPlaceholder(text, options);
  }

  protected byTestId(testId: string): Locator {
    return this.page.getByTestId(testId);
  }

  protected byText(text: string | RegExp): Locator {
    return this.page.getByText(text);
  }

  protected byCss(selector: string): Locator {
    return this.page.locator(selector);
  }
}
