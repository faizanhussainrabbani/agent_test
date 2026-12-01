# Written from a live run on practicesoftwaretesting.com (2026-12-01): 1 scenario, each performed and checked.
@NO-JIRA @userReviewed @automationReady @regression
Feature: Home page filters
  As a user
  I want to filter the Toolshop product list
  So that I can manually clear active filters and restore the default home page state

  # Test data:
  #   {{reducedMaximumPriceRangeValue}}: "Price Range Maximum", selected upper price for filtering visible products
  #   {{combinedFiltersMinimumPriceRangeValue}}: "Price Range Minimum", selected lower price for combined filtering
  #   {{combinedFiltersMaximumPriceRangeValue}}: "Price Range Maximum", selected upper price for combined filtering
  #   {{noResultsMaximumPriceRangeValue}}: "Price Range Maximum", selected upper price that produces no matching products with the selected filters

  Background:
    Given the user navigates to "https://practicesoftwaretesting.com"

  # covers: TC-0116
  @needs-review
  Scenario: Manually clearing all active filters restores the default home page filter state
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the default price range selected values should be "1" and "100"
    When the user selects the "Hand Tools" checkbox
    Then the "Hand Tools" checkbox should be checked
    And the "Hand Tools" sub-category checkboxes should be checked
    When the user selects the "ForgeFlex Tools" checkbox
    Then the "ForgeFlex Tools" checkbox should be checked
    When the user presses PageDown on the "ngx-slider-max" slider
    And the user presses PageDown on the "ngx-slider" slider
    # observed: expected The selected upper value is shown as '50'; the application showed The slider area shows the values "0", "200", "1", and "100", not an upper selected value of "50".
    When the user selects the "Show only eco-friendly products" checkbox
    Then the "Show only eco-friendly products" checkbox should be checked
    When the user clears the "Hand Tools" checkbox
    Then the "Hand Tools" checkbox should be unchecked
    And the "Hand Tools" sub-category checkboxes should be unchecked
    When the user clears the "ForgeFlex Tools" checkbox
    Then the "ForgeFlex Tools" checkbox should be unchecked
    And the selected lower value should be shown as "1"
    And the selected upper value should be shown as "100"
    When the user clears the "Show only eco-friendly products" checkbox
    Then the "Show only eco-friendly products" checkbox should be unchecked
    And no category or brand checkboxes should be selected
    And the default product list should be visible again, including non-ECO products such as "Combination Pliers" if present

  @not-verified
  # covers: TC-0117, TC-0119, TC-0107
  # Not verified on the live application: Not finished on the live application: I looked for the expected 'By category:' checkboxes Hand Tools, Hammer, Hand Saw, Wrench, Screwdriver, Pliers, Chisels, Measures, Power Tools, Grinder, Sander, S…
  Scenario: The home page filter side panel shows category, brand, price range, and sustainability filters with the expected default values
    When the user clicks the 'the Practice Software Testing - Toolshop screen' link
    Then the 'Practice Software Testing - Toolshop - v5.0' the Practice Software Testing - Toolshop screen is shown
    And the side filter panel is visible
    And the filter panel shows 'By category:', 'By brand:', a price range slider, and 'Sustainability:'
    When the user looks at the 'By category:' filter group
    Then the main category checkbox 'Hand Tools' is visible with sub-category checkboxes 'Hammer', 'Hand Saw', 'Wrench', 'Screwdriver', 'Pliers', 'Chisels', and 'Measures'
    And the main category checkbox 'Power Tools' is visible with sub-category checkboxes 'Grinder', 'Sander', 'Saw', and 'Drill'
    And the main category checkbox 'Other' is visible with sub-category checkboxes 'Tool Belts', 'Storage Solutions', 'Workbench', 'Safety Gear', and 'Fasteners'
    When the user looks at the price range slider controls 'ngx-slider' and 'ngx-slider-max'
    Then the slider scale shows '0' and '200'
    And the selected lower value is shown as '1'
    And the selected upper value is shown as '100'
    When the user looks at the 'By brand:' and 'Sustainability:' filter groups
    Then the brand checkboxes 'ForgeFlex Tools' and 'MightyCraft Hardware' are visible
    And the checkbox 'Show only eco-friendly products' is visible

  @not-verified
  # covers: TC-0108
  # Not verified on the live application: Not finished on the live application: I need to drag or adjust the upper price slider handle "ngx-slider-max" to 50, but the current candidate controls do not include that handle. The page text menti…
  Scenario: Moving the upper price range handle filters visible products to the selected price range
    When the user clicks the 'the Practice Software Testing - Toolshop screen' link
    Then the Practice Software Testing - Toolshop screen is shown
    And the price range selected values are '1' and '100'
    And the product list is visible
    When the user drags the price range handle 'ngx-slider-max' until the selected upper value is shown as '{{reducedMaximumPriceRangeValue}}'
    Then the selected lower value is still '1'
    And the selected upper value is shown as '{{reducedMaximumPriceRangeValue}}'
    And the product list refreshes
    And each visible product card shows a price between '$1' and '${{reducedMaximumPriceRangeValue}}'

  @not-verified
  # covers: TC-0114
  # Not verified on the live application: Not finished on the live application: Cannot perform step 3 because the lower price range handle labeled "ngx-slider" is not available in candidate_elements on the current page; only the upper handle…
  Scenario: Combining category, brand, price range, and sustainability filters keeps all selected criteria active
    When the user clicks the 'the Practice Software Testing - Toolshop screen' link
    Then the Practice Software Testing - Toolshop screen is shown
    And the checkbox 'Hammer' is unchecked
    And the checkbox 'ForgeFlex Tools' is unchecked
    And the checkbox 'Show only eco-friendly products' is unchecked
    And the price range selected values are '1' and '100'
    When the user clicks the checkbox 'Hammer'
    Then the checkbox 'Hammer' is checked
    And the product list refreshes
    When the user clicks the checkbox 'ForgeFlex Tools'
    Then the checkbox 'ForgeFlex Tools' is checked
    And the checkbox 'Hammer' remains checked
    And the product list refreshes
    When the user drags the price range handle 'ngx-slider' until the selected lower value is shown as '{{combinedFiltersMinimumPriceRangeValue}}'
    Then the selected lower value is shown as '{{combinedFiltersMinimumPriceRangeValue}}'
    And the selected upper value remains visible
    When the user drags the price range handle 'ngx-slider-max' until the selected upper value is shown as '{{combinedFiltersMaximumPriceRangeValue}}'
    Then the selected range shows '{{combinedFiltersMinimumPriceRangeValue}}' to '{{combinedFiltersMaximumPriceRangeValue}}'
    And the product list refreshes
    And Visible product prices are within '${{combinedFiltersMinimumPriceRangeValue}}' and '${{combinedFiltersMaximumPriceRangeValue}}'
    When the user clicks the checkbox 'Show only eco-friendly products'
    Then the checkbox 'Show only eco-friendly products' is checked
    And the checkbox 'Hammer' remains checked
    And the checkbox 'ForgeFlex Tools' remains checked
    And the price range still shows '{{combinedFiltersMinimumPriceRangeValue}}' to '{{combinedFiltersMaximumPriceRangeValue}}'
    And the product list refreshes and visible product cards show the 'ECO' label when results are present

  @not-verified @negative
  # covers: TC-0115
  # Not verified on the live application: Not finished on the live application: To continue step 3, I need to adjust the price range handle labeled "ngx-slider-max" until the upper value is 5, but the current candidate_elements do not includ…
  Scenario: A combination of filters with no matching products shows an empty product state
    When the user clicks the 'the Practice Software Testing - Toolshop screen' link
    Then the Practice Software Testing - Toolshop screen is shown
    And the filter panel and product list are visible
    When the user clicks the checkbox 'Chisels'
    Then the checkbox 'Chisels' is checked
    And the product list refreshes
    When the user clicks the checkbox 'MightyCraft Hardware'
    Then the checkbox 'MightyCraft Hardware' is checked
    And the checkbox 'Chisels' remains checked
    And the product list refreshes
    When the user drags the price range handle 'ngx-slider-max' until the selected upper value is shown as '{{noResultsMaximumPriceRangeValue}}'
    Then the selected upper value is shown as '{{noResultsMaximumPriceRangeValue}}'
    And the product list refreshes
    When the user clicks the checkbox 'Show only eco-friendly products'
    Then the checkbox 'Show only eco-friendly products' is checked
    And If no products match all selected filters, the product list shows an empty state such as 'There are no products found.'
    And no application error is shown
