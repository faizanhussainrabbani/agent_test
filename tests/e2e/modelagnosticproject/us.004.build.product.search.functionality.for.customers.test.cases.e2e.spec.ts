import { expect, test } from '@playwright/test';
import { SEARCH_TERMS, termPattern } from '@data/factories/search';
import { MESSAGES } from '@data/messages';
import { SearchPage } from '@pages/modelagnosticproject/us.004.build.product.search.functionality.for.customers.test.cases.page';

const RATINGS = [
  MESSAGES.HOME.RATING_A,
  MESSAGES.HOME.RATING_B,
  MESSAGES.HOME.RATING_C,
  MESSAGES.HOME.RATING_D,
  MESSAGES.HOME.RATING_E,
];
const RATING_PATTERN = new RegExp(`^(${RATINGS.join('|')})$`);
// the scenario names no persona: the default account is the existing customer
const CUSTOMER_PERSONA = 'default';

test.describe('Build Product Search Functionality For Customers', () => {
  let search: SearchPage;

  test.beforeEach(async ({ page }) => {
    // Given the user opens the shop and the Toolshop home page is displayed
    search = new SearchPage(page);
    await search.goto();
    await expect(search.searchInput).toBeVisible();
    await expect(search.firstCard).toBeVisible();
  });

  /** Every displayed card name contains the term (ignoring case), and at least one card is shown. */
  async function expectEveryNameContains(term: string, typedTerm: string = term): Promise<void> {
    const pattern = termPattern(term);
    await expect(search.searchedForHeading(typedTerm)).toBeVisible();
    await expect.poll(() => search.cardNames()).not.toHaveLength(0);
    await expect
      .poll(async () => (await search.cardNames()).every((name) => pattern.test(name)))
      .toBe(true);
  }

  /** No displayed card has a name without the term (ignoring case). */
  async function expectNoCardWithoutTerm(term: string): Promise<void> {
    await expect(search.searchedForHeading(term)).toBeVisible();
    await expect(search.nonMatchingCards(term)).toHaveCount(0);
  }

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-returns-only-matching-products-for-a-valid-search-term
  test(
    'Search returns only matching products for a valid search term',
    { tag: ['@regression', '@US-004', '@P1'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the term in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.pliers);

      // Then every displayed product card name contains the term case-insensitively
      await expectEveryNameContains(SEARCH_TERMS.pliers);

      // And no displayed product card has a name that does not contain the term
      await expectNoCardWithoutTerm(SEARCH_TERMS.pliers);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-with-no-matching-products-displays-the-correct-empty-state-message
  test(
    'Search with no matching products displays the correct empty-state message',
    { tag: ['@regression', '@US-004', '@P1'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the term in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.nonexistent);

      // Then the product listing area displays "There are no products found."
      await expect(search.searchedForHeading(SEARCH_TERMS.nonexistent)).toBeVisible();
      await expect(search.emptyMessage).toBeVisible();

      // And no product cards are displayed
      await expect(search.cards).toHaveCount(0);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-is-scoped-to-product-name-only-and-does-not-match-other-attributes
  test(
    'Search is scoped to product name only and does not match other attributes',
    { tag: ['@regression', '@US-004', '@P1'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the term in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.nonNameAttribute);
      await expect(search.searchedForHeading(SEARCH_TERMS.nonNameAttribute)).toBeVisible();

      // Then the results area either displays the empty message or cards (the result is in)
      // LOC-NTH: one card is enough to show that cards are displayed
      await expect(search.foundLine(SEARCH_TERMS.nonNameAttribute)).toBeVisible();
      await expect(search.emptyMessage.or(search.firstCard)).toBeVisible();

      // And no displayed product card is matched solely by product description or brand
      // And the displayed cards, if any, are only those whose names contain the term
      await expect(search.nonMatchingCards(SEARCH_TERMS.nonNameAttribute)).toHaveCount(0);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-with-a-partial-product-name-returns-all-products-whose-names-contain-that-substring
  test(
    'Search with a partial product name returns all products whose names contain that substring',
    { tag: ['@regression', '@US-004', '@P1'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the term in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.hammer);

      // Then every product whose name contains the term is displayed in the results
      // (at least two products match; the page's own "<n> products found" count equals the cards shown)
      await expectEveryNameContains(SEARCH_TERMS.hammer);
      await expect.poll(async () => (await search.cardNames()).length).toBeGreaterThan(1);
      await expect(search.foundLine(SEARCH_TERMS.hammer)).toBeVisible();
      await expect
        .poll(
          async () =>
            (await search.cardNames()).length - (await search.reportedCount(SEARCH_TERMS.hammer)),
        )
        .toBe(0);

      // And no displayed product card has a name that does not contain the term
      await expectNoCardWithoutTerm(SEARCH_TERMS.hammer);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-input-accepts-and-processes-mixed-case-search-terms
  test(
    'Search input accepts and processes mixed-case search terms',
    { tag: ['@regression', '@US-004'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the uppercase term and submits the search
      await search.search(SEARCH_TERMS.uppercasePliers);

      // Then every displayed product card name contains the pliers term case-insensitively
      await expectEveryNameContains(SEARCH_TERMS.pliers, SEARCH_TERMS.uppercasePliers);

      // When the user records the displayed product card names
      await expect(search.foundLine(SEARCH_TERMS.uppercasePliers)).toBeVisible();
      const recorded = await search.cardNames();

      // And the user clears the "Search" field, enters the title-case term and submits the search
      await search.clearTerm();
      await search.search(SEARCH_TERMS.titleCasePliers);

      // Then the same product card names are displayed as the previous search
      await expect(search.searchedForHeading(SEARCH_TERMS.titleCasePliers)).toBeVisible();
      await expect(search.foundLine(SEARCH_TERMS.titleCasePliers)).toBeVisible();
      await expect.poll(() => search.cardNames()).toEqual(recorded);

      // And every displayed product card name contains the pliers term case-insensitively
      await expectEveryNameContains(SEARCH_TERMS.pliers, SEARCH_TERMS.titleCasePliers);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__clearing-the-search-term-and-resubmitting-restores-the-full-product-listing
  test(
    'Clearing the search term and resubmitting restores the full product listing',
    { tag: ['@regression', '@US-004'] },
    async () => {
      // Given the user has searched for the term and search results are displayed
      await search.search(SEARCH_TERMS.pliers);
      await expectEveryNameContains(SEARCH_TERMS.pliers);

      // When the user clears the "Search" field and submits the empty search
      await search.clearTerm();
      await search.submitSearch();

      // Then the full product catalogue is displayed
      await expect(search.pagination).toBeVisible();
      await expect(search.searchedForHeading(SEARCH_TERMS.pliers)).toHaveCount(0);

      // And the product listing is paginated with nine product cards per page
      await expect(search.cards).toHaveCount(9);

      // And the product listing area does not display "There are no products found."
      await expect(search.emptyMessage).toHaveCount(0);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-results-do-not-depend-on-the-user-being-signed-in
  test(
    'Search results do not depend on the user being signed in',
    { tag: ['@regression', '@US-004'] },
    async () => {
      // Given the user is not signed in
      await expect(search.signInLink).toBeVisible();

      // When the user enters the term in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.screwdriver);

      // Then matching product cards are displayed for the term
      await expectEveryNameContains(SEARCH_TERMS.screwdriver);

      // When the user records the displayed product card names
      const visitorNames = await search.cardNames();

      // And the user signs in with the customer account
      await search.signInAs(CUSTOMER_PERSONA);
      await expect(search.myAccountHeading).toBeVisible();

      // And the user navigates to the Toolshop home page
      await search.openHome();
      await expect(search.firstCard).toBeVisible();

      // And the user enters the term in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.screwdriver);

      // Then the same product card names are displayed as the visitor search
      await expect(search.searchedForHeading(SEARCH_TERMS.screwdriver)).toBeVisible();
      await expect.poll(() => search.cardNames()).toEqual(visitorNames);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-with-a-single-character-returns-all-products-whose-names-contain-that-character
  test(
    'Search with a single character returns all products whose names contain that character',
    { tag: ['@regression', '@US-004'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the single character in the "Search" field and submits the search
      // (the page may send no request for a single character, so nothing is awaited but the page's result)
      await search.enterTerm(SEARCH_TERMS.singleCharacter);
      await search.submitSearch();

      // Then the results area either displays the empty message or only cards whose names contain the character
      // LOC-NTH: one card is enough to show that cards are displayed
      await expect(search.emptyMessage.or(search.firstCard)).toBeVisible();

      // And no displayed product card has a name that does not contain the character
      await expect(search.nonMatchingCards(SEARCH_TERMS.singleCharacter)).toHaveCount(0);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-with-special-characters-does-not-cause-an-application-error
  test(
    'Search with special characters does not cause an application error',
    { tag: ['@regression', '@US-004'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the special characters in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.specialCharacters);
      await expect(search.searchedForHeading(SEARCH_TERMS.specialCharacters)).toBeVisible();

      // Then no JavaScript alert is shown
      await expect.poll(() => search.dialogCount).toBe(0);

      // And the page remains stable
      await expect(search.searchInput).toBeVisible();
      await expect(search.searchButton).toBeVisible();

      // And the results area displays the empty message or product cards
      // LOC-NTH: one card is enough to show that cards are displayed
      await expect(search.emptyMessage.or(search.firstCard)).toBeVisible();

      // And no application error or stack trace is shown
      await expect(search.errorIndicators).toHaveCount(0);
    },
  );

  // scenario-slug: us-004-build-product-search-functionality-for-customers-test-cases__search-result-cards-display-the-correct-product-information
  test(
    'Search result cards display the correct product information',
    { tag: ['@regression', '@US-004', '@P1'] },
    async () => {
      // Given the "Search" input field is visible
      await expect(search.searchInput).toBeVisible();

      // When the user enters the term in the "Search" field and submits the search
      await search.search(SEARCH_TERMS.hammer);

      // Then every displayed product card name contains the term case-insensitively
      await expectEveryNameContains(SEARCH_TERMS.hammer);
      await expectNoCardWithoutTerm(SEARCH_TERMS.hammer);

      // And every displayed card shows an image, a name, a price value and a CO₂ rating label from "A" to "E"
      for (const card of await search.cards.all()) {
        await expect.poll(() => search.imageWidth(card)).toBeGreaterThan(0);
        await expect(search.cardName(card)).toHaveText(/\S/);
        await expect(search.cardPrice(card)).toBeVisible();
        await expect(search.cardRating(card)).toHaveText(RATING_PATTERN);
      }
    },
  );
});
