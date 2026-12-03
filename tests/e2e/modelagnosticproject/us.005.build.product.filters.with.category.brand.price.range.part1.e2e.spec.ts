import { expect, test } from '@playwright/test';
import { SLIDER_KEYS } from '@data/factories/filters';
import { MESSAGES } from '@data/messages';
import { FiltersPage } from '@pages/modelagnosticproject/us.005.build.product.filters.with.category.brand.price.range.part1.page';

const F = MESSAGES.FILTERS;
const HAND_TOOLS_SUBS = [
  F.HAMMER,
  F.HAND_SAW,
  F.WRENCH,
  F.SCREWDRIVER,
  F.PLIERS,
  F.CHISELS,
  F.MEASURES,
];
const POWER_TOOLS_SUBS = [F.GRINDER, F.SANDER, F.SAW, F.DRILL];
const OTHER_SUBS = [F.TOOL_BELTS, F.STORAGE_SOLUTIONS, F.WORKBENCH, F.SAFETY_GEAR, F.FASTENERS];

test.describe('Toolshop product filters', () => {
  let filters: FiltersPage;

  test.beforeEach(async ({ page }) => {
    // Given the user navigates to the shop
    filters = new FiltersPage(page);
    await filters.goto();
    await expect(filters.screenHeading).toBeVisible();
    await expect(filters.firstCard).toBeVisible();
  });

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__selecting-hand-tools-selects-every-hand-tools-sub-category-and-keeps-the-price-range
  test(
    'Selecting Hand Tools selects every Hand Tools sub-category and keeps the price range',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the price range selected values should be "1" and "100"
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', MESSAGES.HOME.PAGE_ONE);
      await expect(filters.upperSlider).toHaveAttribute('aria-valuenow', F.PRICE_UPPER_DEFAULT);
      // And the "Hand Tools" checkbox should be unchecked
      await expect(filters.category(F.HAND_TOOLS)).not.toBeChecked();

      // When the user clicks the "Hand Tools" checkbox
      await filters.toggle(filters.category(F.HAND_TOOLS));

      // Then the "Hand Tools" checkbox should be checked
      await expect(filters.category(F.HAND_TOOLS)).toBeChecked();
      // And every sub-category checkbox should be checked
      for (const sub of HAND_TOOLS_SUBS) {
        await expect(filters.category(sub)).toBeChecked();
      }
      // Then the price range selected values should still show "1" and "100"
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', MESSAGES.HOME.PAGE_ONE);
      await expect(filters.upperSlider).toHaveAttribute('aria-valuenow', F.PRICE_UPPER_DEFAULT);
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__selecting-power-tools-selects-every-power-tools-sub-category
  test(
    'Selecting Power Tools selects every Power Tools sub-category',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // When the user clicks "Practice Software Testing - Toolshop"
      await filters.openBrandLink();

      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the "Power Tools" checkbox should be unchecked
      await expect(filters.category(F.POWER_TOOLS)).not.toBeChecked();
      // And the product list should be visible
      await expect(filters.firstCard).toBeVisible();

      // When the user clicks the "Power Tools" checkbox
      await filters.toggle(filters.category(F.POWER_TOOLS));

      // Then the "Power Tools" checkbox should be checked
      await expect(filters.category(F.POWER_TOOLS)).toBeChecked();
      // Then every Power Tools sub-category checkbox should be checked
      for (const sub of POWER_TOOLS_SUBS) {
        await expect(filters.category(sub)).toBeChecked();
      }
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__selecting-other-selects-every-other-sub-category
  test(
    'Selecting Other selects every Other sub-category',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // When the user clicks "Practice Software Testing - Toolshop"
      await filters.openBrandLink();

      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the "Other" checkbox should be unchecked
      await expect(filters.category(F.OTHER)).not.toBeChecked();
      // And the product list should be visible
      await expect(filters.firstCard).toBeVisible();

      // When the user clicks the "Other" checkbox
      await filters.toggle(filters.category(F.OTHER));

      // Then the "Other" checkbox should be checked
      await expect(filters.category(F.OTHER)).toBeChecked();
      // Then every Other sub-category checkbox should be checked
      for (const sub of OTHER_SUBS) {
        await expect(filters.category(sub)).toBeChecked();
      }
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__selecting-only-hammer-applies-a-category-filter-without-selecting-hand-tools
  test(
    'Selecting only Hammer applies a category filter without selecting Hand Tools',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the "Hand Tools" and "Hammer" checkboxes should be unchecked
      await expect(filters.category(F.HAND_TOOLS)).not.toBeChecked();
      await expect(filters.category(F.HAMMER)).not.toBeChecked();

      // When the user clicks the "Hammer" checkbox
      await filters.toggle(filters.category(F.HAMMER));

      // Then the "Hammer" checkbox should be checked
      await expect(filters.category(F.HAMMER)).toBeChecked();
      // And "Hand Tools" should remain unchecked (the site shows no indeterminate state)
      await expect(filters.category(F.HAND_TOOLS)).not.toBeChecked();
      // Then other sub-categories should not be checked
      for (const sub of [F.HAND_SAW, F.WRENCH, F.SCREWDRIVER]) {
        await expect(filters.category(sub)).not.toBeChecked();
      }
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__selecting-one-brand-applies-an-individual-brand-filter
  test(
    'Selecting one brand applies an individual brand filter',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // When the user clicks "Practice Software Testing - Toolshop"
      await filters.openBrandLink();

      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the "By brand:" filter group should be visible
      await expect(filters.brandHeading).toBeVisible();
      // And both brand checkboxes should be visible and unchecked
      await expect(filters.brand(F.FORGEFLEX)).toBeVisible();
      await expect(filters.brand(F.FORGEFLEX)).not.toBeChecked();
      await expect(filters.brand(F.MIGHTYCRAFT)).toBeVisible();
      await expect(filters.brand(F.MIGHTYCRAFT)).not.toBeChecked();

      // When the user clicks the "ForgeFlex Tools" checkbox
      await filters.toggle(filters.brand(F.FORGEFLEX));

      // Then the "ForgeFlex Tools" checkbox should be checked
      await expect(filters.brand(F.FORGEFLEX)).toBeChecked();
      // Then the "MightyCraft Hardware" checkbox should remain unchecked
      await expect(filters.brand(F.MIGHTYCRAFT)).not.toBeChecked();
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__selecting-two-brands-combines-both-filters-and-deselecting-one-leaves-the-remaining-brand-selected
  test(
    'Selecting two brands combines both filters and deselecting one leaves the remaining brand selected',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // When the user clicks "Practice Software Testing - Toolshop"
      await filters.openBrandLink();

      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And both brand checkboxes should be unchecked
      await expect(filters.brand(F.FORGEFLEX)).not.toBeChecked();
      await expect(filters.brand(F.MIGHTYCRAFT)).not.toBeChecked();

      // When the user clicks the "ForgeFlex Tools" checkbox
      await filters.toggle(filters.brand(F.FORGEFLEX));
      // Then the "ForgeFlex Tools" checkbox should be checked
      await expect(filters.brand(F.FORGEFLEX)).toBeChecked();

      // When the user clicks the "MightyCraft Hardware" checkbox
      await filters.toggle(filters.brand(F.MIGHTYCRAFT));
      // Then the "MightyCraft Hardware" checkbox should be checked
      await expect(filters.brand(F.MIGHTYCRAFT)).toBeChecked();
      // And both checkboxes should be checked
      await expect(filters.brand(F.FORGEFLEX)).toBeChecked();
      await expect(filters.brand(F.MIGHTYCRAFT)).toBeChecked();

      // When the user clicks the "ForgeFlex Tools" checkbox
      await filters.toggle(filters.brand(F.FORGEFLEX));
      // Then the "MightyCraft Hardware" checkbox should remain checked
      await expect(filters.brand(F.MIGHTYCRAFT)).toBeChecked();
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__moving-the-price-range-to-the-full-scale-shows-products-across-the-full-price-range
  test(
    'Moving the price range to the full scale shows products across the full price range',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // When the user clicks "Practice Software Testing - Toolshop"
      await filters.openBrandLink();

      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the price range selected values should be "1" and "100"
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', MESSAGES.HOME.PAGE_ONE);
      await expect(filters.upperSlider).toHaveAttribute('aria-valuenow', F.PRICE_UPPER_DEFAULT);

      // When the user presses "ArrowLeft" on the "ngx-slider" slider
      await filters.pressOnLower(SLIDER_KEYS.left);
      // Then the selected upper value should remain visible (and the press has taken effect)
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', F.PRICE_MIN);
      await expect(filters.upperSlider).toBeVisible();
      await expect(filters.upperSlider).toHaveAttribute('aria-valuenow', F.PRICE_UPPER_DEFAULT);

      // When the user presses "End" on the "ngx-slider-max" slider
      await filters.pressOnUpper(SLIDER_KEYS.end);
      // Then the selected lower value should be shown as "0"
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', F.PRICE_MIN);
      // And the selected upper value should be shown as "200"
      await expect(filters.upperSlider).toHaveAttribute('aria-valuenow', F.PRICE_MAX);
      // Then visible product cards should show prices within "$0" and "$200"
      await expect(filters.firstCard).toBeVisible();
      await expect
        .poll(async () => {
          const prices = await filters.cardPrices();
          return (
            prices.length > 0 &&
            prices.every((p) => p >= Number(F.PRICE_MIN) && p <= Number(F.PRICE_MAX))
          );
        })
        .toBe(true);
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__the-price-range-slider-prevents-invalid-overlapping-or-inverted-ranges
  test(
    'The price range slider prevents invalid overlapping or inverted ranges',
    { tag: ['@NO-JIRA', '@regression', '@negative'] },
    async () => {
      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the price range selected values should be "1" and "100"
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', MESSAGES.HOME.PAGE_ONE);
      await expect(filters.upperSlider).toHaveAttribute('aria-valuenow', F.PRICE_UPPER_DEFAULT);

      // When the user presses "End" on the "ngx-slider" slider
      await filters.pressOnLower(SLIDER_KEYS.end);
      // Then the product list should remain visible
      await expect(filters.firstCard).toBeVisible();
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', MESSAGES.HOME.PAGE_ONE);
      await expect(filters.upperSlider).toHaveAttribute('aria-valuenow', F.PRICE_UPPER_DEFAULT);

      // When the user presses "Home" on the "ngx-slider-max" slider
      await filters.pressOnUpper(SLIDER_KEYS.home);
      // Home takes a handle to the scale minimum: wait for that result before checking the invariant
      await expect(filters.lowerSlider).toHaveAttribute('aria-valuenow', F.PRICE_MIN);
      // Then the selected upper value should not become lower than the selected lower value
      await expect
        .poll(async () => {
          const [lower, upper] = await filters.selectedRange();
          return upper >= lower;
        })
        .toBe(true);
      // And the slider should still show a valid price range
      await expect
        .poll(async () => {
          const [lower, upper] = await filters.selectedRange();
          return (
            Number.isFinite(lower) &&
            Number.isFinite(upper) &&
            lower >= Number(F.PRICE_MIN) &&
            upper <= Number(F.PRICE_MAX) &&
            lower <= upper
          );
        })
        .toBe(true);
      // Then no application error should be shown
      await expect(filters.firstCard).toBeVisible();
      await expect(filters.errorIndicators).toHaveCount(0);
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__the-sustainability-checkbox-filters-to-eco-products-and-can-be-turned-off-again
  test(
    'The sustainability checkbox filters to ECO products and can be turned off again',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // When the user clicks "Practice Software Testing - Toolshop"
      await filters.openBrandLink();

      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the eco checkbox should be visible and unchecked
      await expect(filters.ecoCheckbox).toBeVisible();
      await expect(filters.ecoCheckbox).not.toBeChecked();
      // And the product list should be visible
      await expect(filters.firstCard).toBeVisible();

      // When the user clicks the eco checkbox
      await filters.toggle(filters.ecoCheckbox);

      // Then it should be checked
      await expect(filters.ecoCheckbox).toBeChecked();
      // And visible product cards should show the "ECO" label
      // LOC-NTH: one ECO card is enough to show that cards with the label are displayed
      await expect(filters.ecoCards.first()).toBeVisible();
      await expect(filters.nonEcoCards).toHaveCount(0);

      // When the user clicks the eco checkbox again
      await filters.toggle(filters.ecoCheckbox);

      // Then it should be unchecked
      await expect(filters.ecoCheckbox).not.toBeChecked();
      // Then non-ECO products can be visible again
      // LOC-NTH: one non-ECO card is enough to show that the restriction is gone
      await expect(filters.nonEcoCards.first()).toBeVisible();
    },
  );

  // scenario-slug: us-005-build-product-filters-with-category-brand-price-range-part1__combining-a-category-filter-with-a-brand-filter-keeps-both-filters-selected
  test(
    'Combining a category filter with a brand filter keeps both filters selected',
    { tag: ['@NO-JIRA', '@regression'] },
    async () => {
      // When the user clicks "Practice Software Testing - Toolshop"
      await filters.openBrandLink();

      // Then the screen should be shown
      await expect(filters.screenHeading).toBeVisible();
      // And the "Hand Tools" and "ForgeFlex Tools" checkboxes should be unchecked
      await expect(filters.category(F.HAND_TOOLS)).not.toBeChecked();
      await expect(filters.brand(F.FORGEFLEX)).not.toBeChecked();

      // When the user clicks the "Hand Tools" checkbox
      await filters.toggle(filters.category(F.HAND_TOOLS));
      // Then the "Hand Tools" checkbox should be checked
      await expect(filters.category(F.HAND_TOOLS)).toBeChecked();
      // And every sub-category checkbox should be checked
      for (const sub of HAND_TOOLS_SUBS) {
        await expect(filters.category(sub)).toBeChecked();
      }

      // When the user clicks the "ForgeFlex Tools" checkbox
      await filters.toggle(filters.brand(F.FORGEFLEX));
      // Then the "ForgeFlex Tools" checkbox should be checked
      await expect(filters.brand(F.FORGEFLEX)).toBeChecked();
      // Then the "Hand Tools" checkbox should remain checked
      await expect(filters.category(F.HAND_TOOLS)).toBeChecked();
    },
  );
});
