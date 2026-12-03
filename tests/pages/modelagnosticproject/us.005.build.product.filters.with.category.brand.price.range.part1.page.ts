import type { Locator } from '@playwright/test';
import { escapeRegExp } from '@data/factories/search';
import type { SliderKey } from '@data/factories/filters';
import { MESSAGES } from '@data/messages';
import { BasePage } from '@pages/base.page';

const PRODUCTS_API_PATH = '/products';
const PRODUCTS_API_METHOD = 'QUERY';
const ERROR_PATTERN = new RegExp(
  [
    MESSAGES.SEARCH.ERROR_STACK_TRACE,
    MESSAGES.SEARCH.ERROR_UNCAUGHT,
    MESSAGES.SEARCH.ERROR_INTERNAL_SERVER,
  ]
    .map(escapeRegExp)
    .join('|'),
  'i',
);

export class FiltersPage extends BasePage {
  protected readonly path = MESSAGES.HOME.HOME_PATH;

  // ---- screen

  get screenHeading(): Locator {
    return this.byRole('heading', { level: 1, name: MESSAGES.FILTERS.TOOLSHOP, exact: true });
  }

  get brandLink(): Locator {
    return this.byRole('link', { name: MESSAGES.FILTERS.TOOLSHOP, exact: true });
  }

  async openBrandLink(): Promise<void> {
    await this.brandLink.click();
  }

  // ---- filters

  private get categories(): Locator {
    return this.byRole('group', { name: MESSAGES.FILTERS.CATEGORIES_GROUP, exact: true });
  }

  private get brands(): Locator {
    return this.byRole('group', { name: MESSAGES.FILTERS.BRANDS_GROUP, exact: true });
  }

  get brandHeading(): Locator {
    return this.byRole('heading', { level: 4, name: MESSAGES.FILTERS.BRAND_HEADING, exact: true });
  }

  /** A category or sub-category checkbox, by its exact name. */
  category(name: string): Locator {
    return this.categories.getByRole('checkbox', { name, exact: true });
  }

  /** A brand checkbox, by its exact name. */
  brand(name: string): Locator {
    return this.brands.getByRole('checkbox', { name, exact: true });
  }

  get ecoCheckbox(): Locator {
    return this.byRole('checkbox', { name: MESSAGES.FILTERS.ECO_ONLY, exact: true });
  }

  /** Clicks a filter checkbox and waits for the product list request it triggers. */
  async toggle(checkbox: Locator): Promise<void> {
    const response = this.page.waitForResponse(
      (r) =>
        r.request().method() === PRODUCTS_API_METHOD &&
        new URL(r.url()).pathname === PRODUCTS_API_PATH,
    );
    await checkbox.click();
    await response;
  }

  // ---- price range

  get lowerSlider(): Locator {
    return this.byRole('slider', { name: MESSAGES.FILTERS.SLIDER_LOWER, exact: true });
  }

  get upperSlider(): Locator {
    return this.byRole('slider', { name: MESSAGES.FILTERS.SLIDER_UPPER, exact: true });
  }

  async pressOnLower(key: SliderKey): Promise<void> {
    await this.lowerSlider.press(key);
  }

  async pressOnUpper(key: SliderKey): Promise<void> {
    await this.upperSlider.press(key);
  }

  /** The numbers the two handles currently select: [lower, upper]. */
  async selectedRange(): Promise<[number, number]> {
    const lower = await this.lowerSlider.getAttribute('aria-valuenow');
    const upper = await this.upperSlider.getAttribute('aria-valuenow');
    return [Number(lower), Number(upper)];
  }

  // ---- products

  /** One product card: a link that holds a level-5 product name heading. */
  get cards(): Locator {
    return this.byRole('link').filter({ has: this.byRole('heading', { level: 5 }) });
  }

  get firstCard(): Locator {
    // LOC-NTH: the step names the list; one card is enough to show it is displayed
    return this.cards.first();
  }

  /** The "ECO" label a card shows: a span whose text is " ECO " (padded with spaces, plus an icon). */
  private get ecoLabel(): Locator {
    return this.byText(new RegExp(`^\\s*${escapeRegExp(MESSAGES.FILTERS.ECO_LABEL)}\\s*$`));
  }

  get ecoCards(): Locator {
    return this.cards.filter({ has: this.ecoLabel });
  }

  get nonEcoCards(): Locator {
    return this.cards.filter({ hasNot: this.ecoLabel });
  }

  /** The prices (numbers) of the cards shown right now. */
  async cardPrices(): Promise<number[]> {
    const symbol = escapeRegExp(MESSAGES.HOME.CURRENCY_SYMBOL);
    const texts = await this.cards
      .getByText(new RegExp(`^${symbol}\\d+\\.\\d{2}$`))
      .allTextContents();
    return texts.map((t) => Number(t.replace(MESSAGES.HOME.CURRENCY_SYMBOL, '')));
  }

  /** Texts that would show an application error or a stack trace, anywhere on the page. */
  get errorIndicators(): Locator {
    return this.byText(ERROR_PATTERN);
  }
}
