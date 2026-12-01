import type { Locator } from '@playwright/test';
import { MESSAGES } from '@data/messages';
import { BasePage } from '@pages/base.page';

const PRODUCTS_API_PATH = '/products';

export class HomePage extends BasePage {
  protected readonly path = MESSAGES.HOME.HOME_PATH;

  /** One product card: a link that holds a level-5 product name heading. */
  get cards(): Locator {
    return this.byRole('link').filter({ has: this.byRole('heading', { level: 5 }) });
  }

  get firstCard(): Locator {
    // LOC-NTH: the step names the first card by position
    return this.cards.first();
  }

  get lastCard(): Locator {
    // LOC-NTH: the step names the bottom of the grid, i.e. its last card, by position
    return this.cards.last();
  }

  cardName(card: Locator): Locator {
    return card.getByRole('heading', { level: 5 });
  }

  cardImage(card: Locator): Locator {
    return card.getByRole('img');
  }

  cardPrice(card: Locator): Locator {
    const symbol = `\\${MESSAGES.HOME.CURRENCY_SYMBOL}`;
    return card.getByText(new RegExp(`^${symbol}\\d+\\.\\d{2}$`));
  }

  /** The highlighted letter of the CO₂ scale of a card. */
  cardRating(card: Locator): Locator {
    // LOC-ROLE: no role or name in the app (letters are plain generic elements)
    return card.locator('.co2-letter.active');
  }

  /** The pagination: the navigation that holds the page buttons. */
  get pagination(): Locator {
    return this.byRole('navigation').filter({ has: this.pageButton(MESSAGES.HOME.PAGE_ONE) });
  }

  pageButton(pageNumber: string): Locator {
    return this.byRole('button', {
      name: `${MESSAGES.HOME.PAGE_BUTTON_PREFIX}${pageNumber}`,
      exact: true,
    });
  }

  /** The page button of the current page. */
  get activePageButton(): Locator {
    // LOC-ROLE: the current page is only marked by the class of its list item
    return this.pagination.locator('.page-item.active').getByRole('button');
  }

  /** Names of the product cards shown right now. */
  async cardNames(): Promise<string[]> {
    const names = await this.cardName(this.cards).allTextContents();
    return names.map((n) => n.trim());
  }

  /** Natural width of a card's image: above 0 once the picture is rendered. */
  async imageWidth(card: Locator): Promise<number> {
    return this.cardImage(card).evaluate((img) => (img as HTMLImageElement).naturalWidth);
  }

  /** True when the pagination starts below the bottom edge of the last card. */
  async paginationIsBelowCards(): Promise<boolean> {
    const last = await this.lastCard.boundingBox();
    const nav = await this.pagination.boundingBox();
    if (!last || !nav) return false;
    return nav.y >= last.y + last.height;
  }

  async scrollToGridBottom(): Promise<void> {
    await this.lastCard.scrollIntoViewIfNeeded();
  }

  /**
   * Clicks a page number and waits until the cards of the previous page are gone
   * (for pages after the first, also for the products request of that page).
   */
  async goToPage(pageNumber: string): Promise<void> {
    const before = await this.cardNames();
    const requested =
      pageNumber === MESSAGES.HOME.PAGE_ONE
        ? undefined
        : this.page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === PRODUCTS_API_PATH &&
              (r.request().postData() ?? '').includes(`"page":"${pageNumber}"`),
          );
    await this.pageButton(pageNumber).click();
    await requested;
    const previousFirst = this.cards.filter({
      has: this.byRole('heading', { name: before[0], exact: true }),
    });
    // LOC-NTH: a single card is enough to tell the grid has switched; first() avoids strict-mode errors
    await previousFirst.first().waitFor({ state: 'detached' });
  }
}
