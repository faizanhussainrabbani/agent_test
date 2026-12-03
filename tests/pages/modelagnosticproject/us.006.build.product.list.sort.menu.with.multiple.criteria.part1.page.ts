import type { Locator } from '@playwright/test';
import { escapeRegExp } from '@data/factories/search';
import { MESSAGES } from '@data/messages';
import { BasePage } from '@pages/base.page';

const PRODUCTS_API_PATH = '/products';
const SEARCH_API_PATH = '/products/search';
const API_METHOD = 'QUERY';
const SEARCH_COUNT_TEST_ID = 'search-result-count';

export class SortPage extends BasePage {
  protected readonly path = MESSAGES.HOME.HOME_PATH;

  // ---- sort combobox

  get sortCombobox(): Locator {
    return this.byRole('combobox', { name: MESSAGES.SORT.SORT_LABEL, exact: true });
  }

  /** The named options of the sort combobox (the unnamed placeholder option is not a sort option). */
  get sortOptions(): Locator {
    return this.sortCombobox.getByRole('option').filter({ hasText: /\S/ });
  }

  sortOption(name: string): Locator {
    return this.sortCombobox.getByRole('option', { name, exact: true });
  }

  /** Opens the combobox (a click on it). */
  async openSort(): Promise<void> {
    await this.sortCombobox.click();
  }

  /** Chooses an option and waits for the products request it triggers. */
  async chooseSort(label: string): Promise<void> {
    const response = this.page.waitForResponse(
      (r) => r.request().method() === API_METHOD && new URL(r.url()).pathname === PRODUCTS_API_PATH,
    );
    await this.sortCombobox.selectOption({ label });
    await response;
  }

  /** True when the bottom of the sort combobox is not below the top of the first product card. */
  async sortIsAboveCards(): Promise<boolean> {
    const sort = await this.sortCombobox.boundingBox();
    const card = await this.firstCard.boundingBox();
    if (!sort || !card) return false;
    return sort.y + sort.height <= card.y;
  }

  // ---- products

  /** One product card: a link that holds a level-5 product name heading. */
  get cards(): Locator {
    return this.byRole('link').filter({ has: this.byRole('heading', { level: 5 }) });
  }

  get firstCard(): Locator {
    // LOC-NTH: the step names the listing; the first card by position shows it is displayed
    return this.cards.first();
  }

  get lastCard(): Locator {
    // LOC-NTH: the step names the bottom of the listing, i.e. its last card, by position
    return this.cards.last();
  }

  private cardName(card: Locator): Locator {
    return card.getByRole('heading', { level: 5 });
  }

  /** Names of the product cards shown right now. */
  async cardNames(): Promise<string[]> {
    const names = await this.cardName(this.cards).allTextContents();
    return names.map((n) => n.trim());
  }

  /** The prices (numbers) of the cards shown right now. */
  async cardPrices(): Promise<number[]> {
    const symbol = escapeRegExp(MESSAGES.HOME.CURRENCY_SYMBOL);
    const texts = await this.cards
      .getByText(new RegExp(`^${symbol}\\d+\\.\\d{2}$`))
      .allTextContents();
    return texts.map((t) => Number(t.replace(MESSAGES.HOME.CURRENCY_SYMBOL, '')));
  }

  /** The highlighted CO₂ letters of the cards shown right now. */
  async cardRatings(): Promise<string[]> {
    // LOC-ROLE: no role or name in the app (letters are plain generic elements)
    const letters = await this.cards.locator('.co2-letter.active').allTextContents();
    return letters.map((l) => l.trim());
  }

  // ---- pagination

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

  /** True when the pagination starts below the bottom edge of the last card. */
  async paginationIsBelowCards(): Promise<boolean> {
    const last = await this.lastCard.boundingBox();
    const nav = await this.pagination.boundingBox();
    if (!last || !nav) return false;
    return nav.y >= last.y + last.height;
  }

  /** Clicks a page button and waits until the first card of the previous page is gone. */
  async goToPage(pageNumber: string): Promise<void> {
    const before = await this.cardNames();
    await this.pageButton(pageNumber).click();
    const previousFirst = this.cards.filter({
      has: this.byRole('heading', { name: before[0], exact: true }),
    });
    // LOC-NTH: a single card is enough to tell the grid has switched; first() avoids strict-mode errors
    await previousFirst.first().waitFor({ state: 'detached' });
  }

  // ---- category filter

  private get categories(): Locator {
    return this.byRole('group', { name: MESSAGES.FILTERS.CATEGORIES_GROUP, exact: true });
  }

  /** A category or sub-category checkbox, by its exact name. */
  category(name: string): Locator {
    return this.categories.getByRole('checkbox', { name, exact: true });
  }

  /** Clicks a category checkbox and waits for the products request it triggers. */
  async toggleCategory(name: string): Promise<void> {
    const response = this.page.waitForResponse(
      (r) => r.request().method() === API_METHOD && new URL(r.url()).pathname === PRODUCTS_API_PATH,
    );
    await this.category(name).click();
    await response;
  }

  // ---- search

  get searchInput(): Locator {
    return this.byRole('textbox', { name: MESSAGES.SEARCH.SEARCH_LABEL, exact: true });
  }

  get searchButton(): Locator {
    return this.byRole('button', { name: MESSAGES.SEARCH.SEARCH_LABEL, exact: true });
  }

  async enterTerm(term: string): Promise<void> {
    await this.searchInput.fill(term);
  }

  /** Clicks Search and waits for the search request's response. */
  async submitSearch(): Promise<void> {
    const response = this.page.waitForResponse(
      (r) => r.request().method() === API_METHOD && new URL(r.url()).pathname === SEARCH_API_PATH,
    );
    await this.searchButton.click();
    await response;
  }

  /** The heading above search results: "Searched for: <term>". */
  searchedForHeading(term: string): Locator {
    return this.byRole('heading', {
      level: 3,
      name: `${MESSAGES.SEARCH.SEARCHED_FOR_PREFIX} ${term}`,
      exact: true,
    });
  }

  /** The line "<n> products found for '<term>'". */
  foundLine(term: string): Locator {
    // the explorer reported the line as one paragraph with no role or name: data-test search-result-count
    return this.byTestId(SEARCH_COUNT_TEST_ID).filter({
      hasText: new RegExp(`^\\d+ ${MESSAGES.SEARCH.PRODUCTS_FOUND_FOR} '${escapeRegExp(term)}'$`),
    });
  }
}
