import { expect, test } from '@playwright/test';
import { MESSAGES } from '@data/messages';
import { HomePage } from '@pages/modelagnosticproject/us.003.build.home.page.product.cards.with.pagination.test.cases.page';

const RATINGS = [
  MESSAGES.HOME.RATING_A,
  MESSAGES.HOME.RATING_B,
  MESSAGES.HOME.RATING_C,
  MESSAGES.HOME.RATING_D,
  MESSAGES.HOME.RATING_E,
];
const RATING_PATTERN = new RegExp(`^(${RATINGS.join('|')})$`);

test.describe('US-003 Build Home Page Product Cards With Pagination', () => {
  let home: HomePage;

  test.beforeEach(async ({ page }) => {
    // Given the user is on the home page and it has fully loaded
    home = new HomePage(page);
    await home.goto();
    await expect(home.firstCard).toBeVisible();
    await expect(home.pagination).toBeVisible();
    await expect(home.activePageButton).toHaveText(MESSAGES.HOME.PAGE_ONE);
  });

  /** Every visible card shows image, name, price and a CO₂ rating letter A to E. */
  async function expectCardElements(): Promise<void> {
    const cards = await home.cards.all();
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      await expect.poll(() => home.imageWidth(card)).toBeGreaterThan(0);
      await expect(home.cardName(card)).toHaveText(/\S/);
      await expect(home.cardPrice(card)).toBeVisible();
      await expect(home.cardRating(card)).toHaveText(RATING_PATTERN);
    }
  }

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__home-page-displays-exactly-nine-product-cards-per-page
  test(
    'Home Page Displays Exactly Nine Product Cards Per Page',
    { tag: ['@regression', '@US-003', '@P1'] },
    async () => {
      // Given the first page product card grid is visible
      await expect(home.firstCard).toBeVisible();

      // When the user counts the visible product cards on the first page
      // Then exactly 9 product cards are displayed
      await expect(home.cards).toHaveCount(9);
    },
  );

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__each-product-card-displays-picture-name-price-and-co-rating
  test(
    'Each Product Card Displays Picture, Name, Price, and CO₂ Rating',
    { tag: ['@regression', '@US-003', '@P1'] },
    async () => {
      // Given the first page product card grid is visible
      await expect(home.cards).toHaveCount(9);

      // When the user inspects each visible product card on the first page
      // Then each visible card shows image, name, price with currency symbol and a rating letter
      await expectCardElements();
    },
  );

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__pagination-controls-are-visible-below-product-cards
  test(
    'Pagination Controls Are Visible Below Product Cards',
    { tag: ['@regression', '@US-003', '@P1'] },
    async () => {
      // Given the first page product card grid is visible
      await expect(home.cards).toHaveCount(9);

      // When the user scrolls to the bottom of the product card grid
      await home.scrollToGridBottom();

      // Then pagination controls are visible below the product cards
      await expect(home.pagination).toBeInViewport();
      await expect.poll(() => home.paginationIsBelowCards()).toBe(true);
    },
  );

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__clicking-a-page-number-navigates-to-the-correct-page-and-displays-new-products
  test(
    'Clicking a Page Number Navigates to the Correct Page and Displays New Products',
    { tag: ['@regression', '@US-003', '@P1'] },
    async () => {
      // Given the first page product card grid is visible
      await expect(home.cards).toHaveCount(9);

      // When the user records the product names displayed on page 1
      const page1Names = await home.cardNames();

      // And the user clicks the page number "2" in the pagination controls
      await home.goToPage(MESSAGES.HOME.PAGE_TWO);

      // Then page 2 product cards are displayed
      await expect(home.activePageButton).toHaveText(MESSAGES.HOME.PAGE_TWO);
      await expect(home.firstCard).toBeVisible();

      // And up to 9 product cards are displayed on page 2
      await expect.poll(() => home.cards.count()).toBeGreaterThan(0);
      await expect.poll(() => home.cards.count()).toBeLessThanOrEqual(9);

      // When the user records the product names displayed on page 2
      const page2Names = await home.cardNames();

      // Then no product name from page 1 appears on page 2
      expect(page2Names.length).toBeGreaterThan(0);
      for (const name of page2Names) {
        expect(page1Names).not.toContain(name);
      }
    },
  );

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__product-cards-on-page-2-also-show-all-required-card-elements
  test(
    'Product Cards on Page 2 Also Show All Required Card Elements',
    { tag: ['@regression', '@US-003', '@P1'] },
    async () => {
      // Given the first page product card grid is visible
      await expect(home.cards).toHaveCount(9);

      // When the user clicks the page number "2" in the pagination controls
      await home.goToPage(MESSAGES.HOME.PAGE_TWO);

      // Then page 2 product cards are displayed
      await expect(home.activePageButton).toHaveText(MESSAGES.HOME.PAGE_TWO);
      await expect(home.firstCard).toBeVisible();

      // When the user inspects each visible product card on page 2
      // Then each visible card shows image, name, price with currency symbol and a rating letter
      await expectCardElements();
    },
  );

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__co-rating-values-are-constrained-to-valid-range-a-through-e
  test(
    'CO₂ Rating Values Are Constrained to Valid Range A Through E',
    { tag: ['@regression', '@US-003', '@P1'] },
    async () => {
      // Given the first page product card grid is visible
      await expect(home.cards).toHaveCount(9);

      // When the user reads the CO₂ rating value on each of the 9 visible product cards
      const cards = await home.cards.all();
      expect(cards).toHaveLength(9);

      // Then each CO₂ rating value is one of "A", "B", "C", "D", or "E"
      // And no product card shows a missing CO₂ rating value
      // And no product card shows a CO₂ rating value outside "A" through "E"
      for (const card of cards) {
        await expect(home.cardRating(card)).toHaveCount(1);
        await expect(home.cardRating(card)).toHaveText(RATING_PATTERN);
      }
    },
  );

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__navigating-back-to-page-1-from-page-2-restores-original-products
  test(
    'Navigating Back to Page 1 from Page 2 Restores Original Products',
    { tag: ['@regression', '@US-003'] },
    async () => {
      // Given the first page product card grid is visible
      await expect(home.cards).toHaveCount(9);

      // When the user records the product names displayed on page 1
      const page1Names = await home.cardNames();

      // And the user clicks the page number "2" in the pagination controls
      await home.goToPage(MESSAGES.HOME.PAGE_TWO);

      // Then page 2 product cards are displayed
      await expect(home.activePageButton).toHaveText(MESSAGES.HOME.PAGE_TWO);
      await expect(home.firstCard).toBeVisible();

      // When the user clicks the page number "1" in the pagination controls
      await home.goToPage(MESSAGES.HOME.PAGE_ONE);

      // Then page 1 product cards are displayed
      await expect(home.activePageButton).toHaveText(MESSAGES.HOME.PAGE_ONE);
      await expect(home.cards).toHaveCount(9);

      // And the same 9 product names from the initial page 1 load are displayed
      await expect.poll(() => home.cardNames()).toEqual(page1Names);
    },
  );

  // scenario-slug: us-003-build-home-page-product-cards-with-pagination-test-cases__home-page-product-cards-are-visible-without-signing-in
  test(
    'Home Page Product Cards Are Visible Without Signing In',
    { tag: ['@regression', '@US-003', '@P1'] },
    async ({ context }) => {
      // Given the visitor has no active session cookies for the shop
      await context.clearCookies();

      // When the visitor opens the home page
      await home.goto(); // NAV-ONCE: the scenario opens the home page itself, after the cookies are cleared

      // Then 9 product cards are visible
      await expect(home.cards).toHaveCount(9);

      // And each visible product card shows image, name, price with currency symbol and a rating letter
      await expectCardElements();

      // And pagination controls are visible below the product cards
      await home.scrollToGridBottom();
      await expect(home.pagination).toBeInViewport();
      await expect.poll(() => home.paginationIsBelowCards()).toBe(true);
    },
  );
});
