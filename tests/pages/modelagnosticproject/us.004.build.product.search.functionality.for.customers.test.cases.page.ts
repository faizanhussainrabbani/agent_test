import type { Locator, Page } from '@playwright/test';
import { escapeRegExp, termPattern } from '@data/factories/search';
import { MESSAGES } from '@data/messages';
import { credentialsFor } from '@support/auth';
import { BasePage } from '@pages/base.page';

const SEARCH_API_PATH = '/products/search';
const SEARCH_API_METHOD = 'QUERY';
const LOGIN_API_PATH = '/users/login';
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

export class SearchPage extends BasePage {
  protected readonly path = MESSAGES.HOME.HOME_PATH;

  private dialogsSeen = 0;

  constructor(page: Page) {
    super(page);
    // a dialog the page opens is dismissed (so the page never hangs) and counted
    page.on('dialog', (dialog) => {
      this.dialogsSeen += 1;
      void dialog.dismiss();
    });
  }

  get dialogCount(): number {
    return this.dialogsSeen;
  }

  // ---- search form

  get searchInput(): Locator {
    return this.byRole('textbox', { name: MESSAGES.SEARCH.SEARCH_LABEL, exact: true });
  }

  get searchButton(): Locator {
    return this.byRole('button', { name: MESSAGES.SEARCH.SEARCH_LABEL, exact: true });
  }

  async enterTerm(term: string): Promise<void> {
    await this.searchInput.fill(term);
  }

  async clearTerm(): Promise<void> {
    await this.searchInput.fill('');
  }

  /** Clicks Search without waiting for anything (the page may send no request for this term). */
  async submitSearch(): Promise<void> {
    await this.searchButton.click();
  }

  /** Clicks Search and waits for the search request's response. */
  async submitSearchAndWait(): Promise<void> {
    const response = this.page.waitForResponse(
      (r) =>
        r.request().method() === SEARCH_API_METHOD && new URL(r.url()).pathname === SEARCH_API_PATH,
    );
    await this.searchButton.click();
    await response;
  }

  /** Types `term`, submits and waits for the response. */
  async search(term: string): Promise<void> {
    await this.enterTerm(term);
    await this.submitSearchAndWait();
  }

  // ---- results

  /** The heading above search results: "Searched for: <term>". */
  searchedForHeading(term: string): Locator {
    return this.byRole('heading', {
      level: 3,
      name: `${MESSAGES.SEARCH.SEARCHED_FOR_PREFIX} ${term}`,
      exact: true,
    });
  }

  /** The results column: holds the "Searched for" heading, the count line, the cards and the empty message. */
  get results(): Locator {
    // LOC-ROLE: no role or name in the app (a plain column; the explorer reported div.col-md-9)
    return this.byCss('.col-md-9');
  }

  /** The line "<n> products found for '<term>'". */
  foundLine(term: string): Locator {
    return this.results.getByText(
      new RegExp(`^\\d+ ${MESSAGES.SEARCH.PRODUCTS_FOUND_FOR} '${escapeRegExp(term)}'$`),
    );
  }

  /** The number the page reports in its "<n> products found" line. */
  async reportedCount(term: string): Promise<number> {
    const text = (await this.foundLine(term).textContent()) ?? '';
    return Number.parseInt(text, 10);
  }

  get emptyMessage(): Locator {
    return this.results.getByText(new RegExp(`^${escapeRegExp(MESSAGES.SEARCH.NO_PRODUCTS)}$`));
  }

  /** Texts that would show an application error or a stack trace, anywhere on the page. */
  get errorIndicators(): Locator {
    return this.byText(ERROR_PATTERN);
  }

  /** One product card: a link that holds a level-5 product name heading. */
  get cards(): Locator {
    return this.byRole('link').filter({ has: this.byRole('heading', { level: 5 }) });
  }

  get firstCard(): Locator {
    // LOC-NTH: the step names the first card by position
    return this.cards.first();
  }

  /** Cards whose name contains `term`, ignoring case. */
  matchingCards(term: string): Locator {
    return this.cards.filter({
      has: this.byRole('heading', { level: 5, name: termPattern(term) }),
    });
  }

  /** Cards whose name does not contain `term`, ignoring case. */
  nonMatchingCards(term: string): Locator {
    return this.cards.filter({
      hasNot: this.byRole('heading', { level: 5, name: termPattern(term) }),
    });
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

  /** Names of the product cards shown right now. */
  async cardNames(): Promise<string[]> {
    const names = await this.cardName(this.cards).allTextContents();
    return names.map((n) => n.trim());
  }

  /** Natural width of a card's image: above 0 once the picture is rendered. */
  async imageWidth(card: Locator): Promise<number> {
    return this.cardImage(card).evaluate((img) => (img as HTMLImageElement).naturalWidth);
  }

  /** The pagination: the navigation that holds the page buttons. */
  get pagination(): Locator {
    return this.byRole('navigation').filter({
      has: this.byRole('button', {
        name: `${MESSAGES.HOME.PAGE_BUTTON_PREFIX}${MESSAGES.HOME.PAGE_ONE}`,
        exact: true,
      }),
    });
  }

  // ---- sign in and navigation

  get mainMenu(): Locator {
    return this.byRole('menubar', { name: MESSAGES.LOGIN.MAIN_MENU });
  }

  get signInLink(): Locator {
    return this.mainMenu.getByRole('link', { name: MESSAGES.LOGIN.SIGN_IN_LINK });
  }

  get homeLink(): Locator {
    return this.mainMenu.getByRole('link', { name: MESSAGES.SEARCH.HOME_LINK, exact: true });
  }

  get emailInput(): Locator {
    return this.byRole('textbox', { name: MESSAGES.LOGIN.EMAIL_LABEL });
  }

  get passwordInput(): Locator {
    return this.byLabel(MESSAGES.LOGIN.PASSWORD_LABEL);
  }

  get loginButton(): Locator {
    return this.byRole('button', { name: MESSAGES.LOGIN.LOGIN_BUTTON });
  }

  get myAccountHeading(): Locator {
    return this.byRole('heading', { name: MESSAGES.LOGIN.MY_ACCOUNT_HEADING });
  }

  /** Opens the sign-in page from the main menu and signs in as the configured account `persona`. */
  async signInAs(persona: string): Promise<void> {
    const credentials = credentialsFor(persona);
    await this.signInLink.click();
    await this.emailInput.fill(credentials.email);
    await this.passwordInput.fill(credentials.password);
    const response = this.page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === LOGIN_API_PATH,
    );
    await this.loginButton.click();
    await response;
  }

  async openHome(): Promise<void> {
    await this.homeLink.click();
  }
}
