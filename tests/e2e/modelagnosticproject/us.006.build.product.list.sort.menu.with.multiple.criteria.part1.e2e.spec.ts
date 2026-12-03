import { expect, test } from '@playwright/test';
import { EXISTING_PRODUCT_SEARCH_TERM } from '@data/factories/sort';
import { termPattern } from '@data/factories/search';
import { MESSAGES } from '@data/messages';
import { SortPage } from '@pages/modelagnosticproject/us.006.build.product.list.sort.menu.with.multiple.criteria.part1.page';

const S = MESSAGES.SORT;
const F = MESSAGES.FILTERS;
const H = MESSAGES.HOME;
const SORT_OPTIONS = [S.NAME_ASC, S.NAME_DESC, S.PRICE_DESC, S.PRICE_ASC, S.CO2_ASC, S.CO2_DESC];
const HAND_TOOLS_SUBS = [
  F.HAMMER,
  F.HAND_SAW,
  F.WRENCH,
  F.SCREWDRIVER,
  F.PLIERS,
  F.CHISELS,
  F.MEASURES,
];
const RATING_SCALE: string[] = [H.RATING_A, H.RATING_B, H.RATING_C, H.RATING_D, H.RATING_E];

/** True when every neighbouring pair satisfies `cmp(previous, next) <= 0`; false for an empty list. */
function isOrdered<T>(values: T[], cmp: (a: T, b: T) => number): boolean {
  return values.length > 0 && values.every((v, i) => i === 0 || cmp(values[i - 1], v) <= 0);
}

const byName = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
const byPrice = (a: number, b: number): number => a - b;
const byRating = (a: string, b: string): number =>
  RATING_SCALE.indexOf(a) - RATING_SCALE.indexOf(b);

test.describe('Product listing sort', () => {
  let sort: SortPage;

  test.beforeEach(async ({ page }) => {
    // Given the user navigates to the shop
    sort = new SortPage(page);
    await sort.goto();
    await expect(sort.firstCard).toBeVisible();
    await expect(sort.sortCombobox).toBeVisible();
  });

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__sort-combobox-shows-the-available-sort-options
  test('Sort combobox shows the available sort options', { tag: ['@regression'] }, async () => {
    // When the user opens the "sort" combobox
    await sort.openSort();

    // Then the "sort" combobox list should be open
    // SITE-DIFF: the combobox is a native select; its list is not part of the page, so the combobox and its options are checked
    await expect(sort.sortCombobox).toBeVisible();
    // And the options shown should be exactly the six options, in order
    await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);
    for (const option of SORT_OPTIONS) {
      await expect(sort.sortOption(option)).toBeAttached();
    }
    // And no other sort options should be shown
    await expect(sort.sortOptions).toHaveCount(SORT_OPTIONS.length);
  });

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__price-sorting-orders-the-visible-product-cards
  test(
    'Price sorting orders the visible product cards',
    { tag: ['@needs-review', '@regression'] },
    async () => {
      // Then the options "Price (High - Low)" and "Price (Low - High)" should be shown
      await expect(sort.sortOption(S.PRICE_DESC)).toBeAttached();
      await expect(sort.sortOption(S.PRICE_ASC)).toBeAttached();
      // And the product cards should remain visible
      await expect(sort.firstCard).toBeVisible();
      // And the options should be shown again
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);

      // When the user selects "Price (Low - High)" in the "sort" combobox
      await sort.chooseSort(S.PRICE_ASC);

      // Then the visible prices should be ordered from lowest to highest
      await expect.poll(async () => isOrdered(await sort.cardPrices(), byPrice)).toBe(true);
    },
  );

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__selected-price-sort-continues-when-moving-to-page-2
  test(
    'Selected price sort continues when moving to Page-2',
    { tag: ['@regression'] },
    async () => {
      // When the user opens the "sort" combobox
      await sort.openSort();

      // Then the option "Price (Low - High)" should be shown
      await expect(sort.sortOption(S.PRICE_ASC)).toBeAttached();

      // When the user selects "Price (Low - High)" in the "sort" combobox
      await sort.chooseSort(S.PRICE_ASC);

      // Then the visible prices on Page-1 should be ordered from lowest to highest
      await expect.poll(async () => isOrdered(await sort.cardPrices(), byPrice)).toBe(true);
      // And pagination controls including "Page-2" should be visible below the product listing
      await expect(sort.pagination).toBeVisible();
      await expect(sort.pageButton(H.PAGE_TWO)).toBeVisible();
      await expect.poll(() => sort.paginationIsBelowCards()).toBe(true);

      // When the user clicks "Page-2"
      await sort.goToPage(H.PAGE_TWO);

      // Then the "sort" combobox should remain visible above the product listing
      await expect(sort.firstCard).toBeVisible();
      await expect(sort.sortCombobox).toBeVisible();
      await expect.poll(() => sort.sortIsAboveCards()).toBe(true);
    },
  );

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__sorting-by-product-name-orders-the-visible-product-cards-a-to-z-and-z-to-a
  test(
    'Sorting by product name orders the visible product cards A to Z and Z to A',
    { tag: ['@not-verified', '@regression'] },
    async ({ page }) => {
      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the options "Name (A - Z)" and "Name (Z - A)" are shown
      await expect(sort.sortOption(S.NAME_ASC)).toBeAttached();
      await expect(sort.sortOption(S.NAME_DESC)).toBeAttached();

      // When the user chooses "Name (A - Z)" in the combobox "sort"
      await sort.chooseSort(S.NAME_ASC);
      // Then the product listing remains visible on "Practice Software Testing - Toolshop - v5.0"
      await expect(page).toHaveTitle(S.PAGE_TITLE);
      await expect(sort.firstCard).toBeVisible();
      // And the product cards are ordered by product name in ascending alphabetical order
      await expect.poll(async () => isOrdered(await sort.cardNames(), byName)).toBe(true);

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the options are shown again
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);

      // When the user chooses "Name (Z - A)" in the combobox "sort"
      await sort.chooseSort(S.NAME_DESC);
      // Then the product listing remains visible on the same page
      await expect(page).toHaveTitle(S.PAGE_TITLE);
      await expect(sort.firstCard).toBeVisible();
      // And the product cards are ordered by product name in descending alphabetical order
      await expect
        .poll(async () => isOrdered(await sort.cardNames(), (a, b) => byName(b, a)))
        .toBe(true);
      // And the combobox "sort" remains visible above the product listing
      await expect(sort.sortCombobox).toBeVisible();
      await expect.poll(() => sort.sortIsAboveCards()).toBe(true);
    },
  );

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__sorting-by-co-rating-orders-the-visible-product-cards-from-a-to-e-and-e-to-a
  test(
    'Sorting by CO₂ rating orders the visible product cards from A to E and E to A',
    { tag: ['@not-verified', '@regression'] },
    async () => {
      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the options "CO₂ Rating (A - E)" and "CO₂ Rating (E - A)" are shown
      await expect(sort.sortOption(S.CO2_ASC)).toBeAttached();
      await expect(sort.sortOption(S.CO2_DESC)).toBeAttached();

      // When the user chooses "CO₂ Rating (A - E)" in the combobox "sort"
      await sort.chooseSort(S.CO2_ASC);
      // Then the product cards remain visible
      await expect(sort.firstCard).toBeVisible();
      // And the visible product cards are ordered by their selected CO₂ rating from A toward E
      await expect.poll(async () => isOrdered(await sort.cardRatings(), byRating)).toBe(true);

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the options are shown again
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);

      // When the user chooses "CO₂ Rating (E - A)" in the combobox "sort"
      await sort.chooseSort(S.CO2_DESC);
      // Then the product cards remain visible
      await expect(sort.firstCard).toBeVisible();
      // And the visible product cards are ordered by their selected CO₂ rating from E toward A
      await expect
        .poll(async () => isOrdered(await sort.cardRatings(), (a, b) => byRating(b, a)))
        .toBe(true);
    },
  );

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__changing-between-sort-options-updates-the-product-listing-each-time
  test(
    'Changing between sort options updates the product listing each time',
    { tag: ['@not-verified', '@regression'] },
    async () => {
      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the sort options are shown
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);
      // When the user chooses "Name (A - Z)" in the combobox "sort"
      await sort.chooseSort(S.NAME_ASC);
      // Then the product cards are ordered by product name in ascending alphabetical order
      await expect.poll(async () => isOrdered(await sort.cardNames(), byName)).toBe(true);
      const firstNameAscending = (await sort.cardNames())[0];

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the sort options are shown
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);
      // When the user chooses "Name (Z - A)" in the combobox "sort"
      await sort.chooseSort(S.NAME_DESC);
      // Then the product cards are ordered by product name in descending alphabetical order
      await expect
        .poll(async () => isOrdered(await sort.cardNames(), (a, b) => byName(b, a)))
        .toBe(true);
      // And the first visible product card is different from the first visible product card after "Name (A - Z)"
      await expect.poll(async () => (await sort.cardNames())[0]).not.toBe(firstNameAscending);

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the sort options are shown
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);
      // When the user chooses "Price (High - Low)" in the combobox "sort"
      await sort.chooseSort(S.PRICE_DESC);
      // Then the visible prices are ordered from highest to lowest
      await expect
        .poll(async () => isOrdered(await sort.cardPrices(), (a, b) => byPrice(b, a)))
        .toBe(true);
      const firstPriceDescending = (await sort.cardPrices())[0];

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the sort options are shown
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);
      // When the user chooses "Price (Low - High)" in the combobox "sort"
      await sort.chooseSort(S.PRICE_ASC);
      // Then the visible prices are ordered from lowest to highest
      await expect.poll(async () => isOrdered(await sort.cardPrices(), byPrice)).toBe(true);
      // And the first visible product price is different from the first visible product price after "Price (High - Low)"
      await expect.poll(async () => (await sort.cardPrices())[0]).not.toBe(firstPriceDescending);
    },
  );

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__the-sort-combobox-works-while-the-hand-tools-category-filter-is-active
  test(
    'The sort combobox works while the Hand Tools category filter is active',
    { tag: ['@not-verified', '@regression'] },
    async () => {
      // When the user clicks checkbox "Hand Tools"
      await sort.toggleCategory(F.HAND_TOOLS);

      // Then Checkbox "Hand Tools" is checked
      await expect(sort.category(F.HAND_TOOLS)).toBeChecked();
      // And Checkboxes "Hammer", "Hand Saw", "Wrench", "Screwdriver", "Pliers", "Chisels", and "Measures" are checked
      for (const sub of HAND_TOOLS_SUBS) {
        await expect(sort.category(sub)).toBeChecked();
      }
      // And the combobox "sort" remains visible above the filtered product listing
      await expect(sort.firstCard).toBeVisible();
      await expect(sort.sortCombobox).toBeVisible();
      await expect.poll(() => sort.sortIsAboveCards()).toBe(true);

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the options "Name (A - Z)" and "Name (Z - A)" are shown
      await expect(sort.sortOption(S.NAME_ASC)).toBeAttached();
      await expect(sort.sortOption(S.NAME_DESC)).toBeAttached();

      // When the user chooses "Name (A - Z)" in the combobox "sort"
      await sort.chooseSort(S.NAME_ASC);
      // Then the Hand Tools category checkboxes remain checked
      await expect(sort.category(F.HAND_TOOLS)).toBeChecked();
      for (const sub of HAND_TOOLS_SUBS) {
        await expect(sort.category(sub)).toBeChecked();
      }
      // And the filtered product cards are ordered by product name in ascending alphabetical order
      await expect.poll(async () => isOrdered(await sort.cardNames(), byName)).toBe(true);

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the sort options are shown again
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);
      // When the user chooses "Name (Z - A)" in the combobox "sort"
      await sort.chooseSort(S.NAME_DESC);
      // Then the Hand Tools category checkboxes remain checked
      await expect(sort.category(F.HAND_TOOLS)).toBeChecked();
      for (const sub of HAND_TOOLS_SUBS) {
        await expect(sort.category(sub)).toBeChecked();
      }
      // And the filtered product cards are ordered by product name in descending alphabetical order
      await expect
        .poll(async () => isOrdered(await sort.cardNames(), (a, b) => byName(b, a)))
        .toBe(true);
    },
  );

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__the-sort-combobox-works-while-a-search-query-is-active
  test(
    'The sort combobox works while a search query is active',
    { tag: ['@not-verified', '@regression'] },
    async () => {
      const term = EXISTING_PRODUCT_SEARCH_TERM;

      // When the user types "Search" in textbox "Search"
      await sort.enterTerm(term);
      // Then Textbox "Search" contains "Search"
      await expect(sort.searchInput).toHaveValue(term);

      // When the user clicks button "Search"
      await sort.submitSearch();
      // Then the product listing updates to search results for "Search"
      await expect(sort.searchedForHeading(term)).toBeVisible();
      await expect(sort.foundLine(term)).toBeVisible();
      await expect(sort.firstCard).toBeVisible();
      // And the combobox "sort" remains visible above the product listing
      await expect(sort.sortCombobox).toBeVisible();
      await expect.poll(() => sort.sortIsAboveCards()).toBe(true);

      // When the user opens the combobox "sort"
      await sort.openSort();
      // Then the option "Price (High - Low)" is shown
      await expect(sort.sortOption(S.PRICE_DESC)).toBeAttached();

      // When the user chooses "Price (High - Low)" in the combobox "sort"
      await sort.chooseSort(S.PRICE_DESC);
      // Then Textbox "Search" still contains "Search"
      await expect(sort.searchInput).toHaveValue(term);
      // And the visible search result product cards still match "Search"
      await expect(sort.firstCard).toBeVisible();
      for (const card of await sort.cards.all()) {
        await expect(card).toContainText(termPattern(term));
      }
      // And the visible prices are ordered from highest to lowest
      await expect
        .poll(async () => isOrdered(await sort.cardPrices(), (a, b) => byPrice(b, a)))
        .toBe(true);
    },
  );

  // scenario-slug: us-006-build-product-list-sort-menu-with-multiple-criteria-part1__a-signed-in-customer-can-use-the-same-sort-combobox-and-price-sorting
  test(
    'A signed-in customer can use the same sort combobox and price sorting',
    { tag: ['@not-verified', '@regression'] },
    async ({ page }) => {
      // When the user opens the combobox "sort"
      await sort.openSort();

      // Then the combobox list is open
      // SITE-DIFF: the combobox is a native select; its list is not part of the page, so the combobox and its options are checked
      await expect(sort.sortCombobox).toBeVisible();
      // And the options shown are exactly the six options, in order
      await expect(sort.sortOptions).toHaveText(SORT_OPTIONS);
      await expect(sort.sortOptions).toHaveCount(SORT_OPTIONS.length);

      // When the user chooses "Price (Low - High)" in the combobox "sort"
      await sort.chooseSort(S.PRICE_ASC);

      // Then the product listing remains visible on "Practice Software Testing - Toolshop - v5.0"
      await expect(page).toHaveTitle(S.PAGE_TITLE);
      await expect(sort.firstCard).toBeVisible();
      // And the visible prices are ordered from lowest to highest
      await expect.poll(async () => isOrdered(await sort.cardPrices(), byPrice)).toBe(true);
    },
  );
});
