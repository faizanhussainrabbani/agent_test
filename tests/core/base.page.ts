/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-04-15
 * @updated   2026-11-13
 */

import { Page, Locator, expect } from '@playwright/test';
import { AppConfig } from './config-loader';
import { logger } from './logger';

/**
 * Abstract base for every page object. Extends this class — never the raw Page.
 *
 * Responsibilities:
 *  - Holds the Page + AppConfig.
 *  - Provides resilient, role-first locator helpers.
 *  - Standardises navigation, waiting and soft-assertion logging.
 *
 * Page objects expose *intent* methods (`login(...)`) — never raw selectors.
 */
/**
 * Resolve a page's path against the application's base URL, keeping the base's own path.
 *
 * `new URL(path, base)` alone does not do this, and the difference is not cosmetic. A base of
 * `https://host/ede/` with a path of `/` resolves to `https://host/` — the `/ede/` is discarded,
 * silently, because a path beginning with `/` REPLACES the base's path. That is standard URL
 * behaviour and it cost a full run: the planner walked `https://host/ede/` and recorded real
 * locators, then every spec navigated to `https://host/` and timed out waiting for a control that
 * was never going to be on that page.
 *
 * Two corrections, and both are needed:
 *   - the base must end in `/`, or resolution drops its last segment
 *     (`https://host/ede` + `login` -> `https://host/login`);
 *   - the path must not begin with `/`, or it replaces the base's path entirely
 *     (`https://host/ede/` + `/login` -> `https://host/login`).
 *
 * Exported so it can be tested directly, and so nothing has to construct a Page to check it.
 */
export function resolvePageUrl(path: string, baseUrl: string): string {
  // An absolute URL is a deliberate override — a page object pointing at a different host for a
  // reason. Honour it exactly, including its own path.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;

  const base = (baseUrl ?? '').trim();
  if (!base) {
    throw new Error(
      "[base-page] app.baseUrl is empty. Set the project's target website URL, or BASE_URL for " +
        'this tenant — there is nothing to resolve a page path against.',
    );
  }

  const withSlash = base.endsWith('/') ? base : `${base}/`;
  const relative = (path ?? '').replace(/^\/+/, '');
  return new URL(relative, withSlash).toString();
}

/** What `dismissOverlays` needs from a page, so it can be tested without constructing one. */
export interface OverlayIo {
  /** How many dismissable overlays are visible right now. */
  openCount: () => Promise<number>;
  /** Ask the page to close the topmost overlay. */
  escape: () => Promise<void>;
  /** Wait for them all to go. `true` if they did, `false` on timeout. */
  waitForGone: () => Promise<boolean>;
}

/**
 * Close any open overlay, and WAIT until it has actually gone.
 *
 * Exported and IO-free for the same reason `resolvePageUrl` is: so the retry logic can be tested
 * directly, in a second, without a browser.
 *
 * The waiting is the whole point. An overlay closes with an animation, so dismissing one and
 * immediately acting can leave two panels on screen at once — which is how a date-picker cell
 * matched two elements and failed strict mode in code that HAD pressed Escape first.
 *
 * Three attempts because one Escape does not always reach the right layer: focus may sit outside
 * the overlay, or one overlay may sit on top of another. Then a clear failure, which is strictly
 * better than letting the next click time out on a mystery.
 */
export async function dismissOverlays(io: OverlayIo, attempts = 3): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if ((await io.openCount()) === 0) return;
    await io.escape();
    if (await io.waitForGone()) return;
  }
  throw new Error(
    `[base-page] An overlay (dropdown, date picker or popover) is still open after ${attempts} ` +
      'attempts to close it. The next click would fail against it with "intercepts pointer ' +
      'events" on an element that looks perfectly clickable. Close it from the page object — ' +
      'select, then dismiss — rather than relying on the next action to get through it.',
  );
}

export abstract class BasePage {
  protected readonly page: Page;
  protected readonly config: AppConfig;

  constructor(page: Page, config: AppConfig) {
    this.page = page;
    this.config = config;
  }

  /** URL path (relative to baseUrl) this page represents. Override in subclasses. */
  protected abstract readonly path: string;

  async goto(): Promise<void> {
    const target = resolvePageUrl(this.path, this.config.app.baseUrl);
    logger.info('page.goto', { page: this.constructor.name, target });
    await this.page.goto(target, { timeout: this.config.timeouts.navigationMs });
  }

  async assertLoaded(expectedTitlePattern: RegExp): Promise<void> {
    await expect(this.page).toHaveTitle(expectedTitlePattern, {
      timeout: this.config.timeouts.expectMs,
    });
  }

  // ---------- locator helpers ----------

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

  /**
   * CSS for "a floating layer that can swallow the next click" — dropdown panels, date pickers,
   * popovers. Override in a page object whose app uses a component library not covered here.
   *
   * Deliberately library-shaped rather than app-shaped: these are the wrappers the common UI kits
   * render their overlays into, and an app is almost always built on one of them.
   */
  protected readonly overlaySelectors: readonly string[] = [
    '[data-pc-section="overlay"]', // PrimeNG p-select / p-multiselect
    '.p-datepicker-panel', // PrimeNG date picker
    '.p-overlaypanel',
    '.cdk-overlay-pane', // Angular Material / CDK
    '[data-radix-popper-content-wrapper]', // Radix
    '.MuiPopover-paper', // MUI
  ];

  /**
   * Close any open dropdown, date picker or popover, and WAIT until it has actually gone.
   *
   * An open overlay does not merely look untidy — it physically covers whatever is underneath, so
   * the next click fails against an element Playwright can see perfectly well. The failure says so,
   * but not in a way anyone reads as "a dropdown is still open":
   *
   *     - element is visible, enabled and stable
   *     - <div class="p-multiselect-overlay"> ... intercepts pointer events
   *
   * That cost six of nine failures in one suite, across three separate runs, and every one of them
   * presented as a fifteen-second timeout on a button that was fine.
   *
   * The waiting is the part that matters, and it is why pressing Escape inline is not enough. An
   * overlay closes with an animation, so a dismissal followed immediately by the next action can
   * leave two panels on screen at once — which is how a date-picker cell ended up matching two
   * elements and failing strict mode, in code that HAD pressed Escape first.
   *
   * Retries because one Escape does not always reach the right layer: focus may sit outside the
   * overlay, or one overlay may sit on top of another. Three attempts, then a clear failure naming
   * the cause, which is strictly better than letting the next click time out on a mystery.
   */
  protected async dismissOpenOverlays(): Promise<void> {
    const open = this.page.locator(this.overlaySelectors.join(', ')).filter({ visible: true });
    await dismissOverlays({
      openCount: () => open.count(),
      escape: () => this.page.keyboard.press('Escape'),
      waitForGone: async () => {
        try {
          await expect(open).toHaveCount(0, { timeout: this.config.timeouts.actionMs });
          return true;
        } catch {
          return false;
        }
      },
    });
  }

  async takeScreenshot(): Promise<Buffer> {
    return this.page.screenshot();
  }
}

export { expect } from '@playwright/test';
// `Download` is here because page objects that handle file exports import it from `@core/base.page`,
// and this file is PLATFORM-OWNED: every run refreshes it from the platform copy. An agent that
// added the export inside a workspace had it wiped by the next refresh, so the same "has no exported
// member 'Download'" error came back run after run -- and on one run a fixer added it as an IMPORT
// too, which lint rejected as unused, and that was the error the run failed on. A type re-export
// needs no import; it belongs here, in the copy that survives.
// `Page` for the same reason: a tenant's sign-in page object needs it for its `signIn(page, persona)`
// hook, and `@playwright/test` is off limits outside tests/core (TCF OMS, 2026-11-05: two checks
// failed on that import, copied from the agent's own example).
export type { Download, Locator, Page } from '@playwright/test';
