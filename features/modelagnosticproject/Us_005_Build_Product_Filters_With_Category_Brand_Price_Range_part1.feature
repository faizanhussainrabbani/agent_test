# Written from a live run on practicesoftwaretesting.com (2026-12-01): 10 scenarios, each performed and checked.
@NO-JIRA @userReviewed @automationReady @regression
Feature: Toolshop product filters
  As a shopper
  I want to filter the Toolshop product list by category, brand, sustainability, and price
  So that I can narrow the products shown

  Background:
    Given the user navigates to "https://practicesoftwaretesting.com"

  # covers: TC-0100, TC-0120
  Scenario: Selecting Hand Tools selects every Hand Tools sub-category and keeps the price range
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the price range selected values should be "1" and "100"
    And the "Hand Tools" checkbox should be unchecked
    When the user clicks the "Hand Tools" checkbox
    Then the "Hand Tools" checkbox should be checked
    And the "Hammer", "Hand Saw", "Wrench", "Screwdriver", "Pliers", "Chisels", and "Measures" checkboxes should be checked
    Then the price range selected values should still show "1" and "100"

  # covers: TC-0101
  Scenario: Selecting Power Tools selects every Power Tools sub-category
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the "Power Tools" checkbox should be unchecked
    And the product list should be visible
    When the user clicks the "Power Tools" checkbox
    Then the "Power Tools" checkbox should be checked
    Then the "Grinder", "Sander", "Saw", and "Drill" checkboxes should be checked

  # covers: TC-0102
  Scenario: Selecting Other selects every Other sub-category
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the "Other" checkbox should be unchecked
    And the product list should be visible
    When the user clicks the "Other" checkbox
    Then the "Other" checkbox should be checked
    Then the "Tool Belts", "Storage Solutions", "Workbench", "Safety Gear", and "Fasteners" checkboxes should be checked

  # covers: TC-0103
  Scenario: Selecting only Hammer applies a category filter without selecting Hand Tools
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the "Hand Tools" checkbox should be unchecked
    And the "Hammer" checkbox should be unchecked
    When the user clicks the "Hammer" checkbox
    Then the "Hammer" checkbox should be checked
    And the "Hand Tools" checkbox should remain unchecked or become partially selected only if the UI supports an indeterminate parent state
    Then other "Hand Tools" sub-category checkboxes such as "Hand Saw", "Wrench", and "Screwdriver" should not be checked

  # covers: TC-0104
  Scenario: Selecting one brand applies an individual brand filter
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the "By brand:" filter group should be visible
    And the "ForgeFlex Tools" checkbox should be visible and unchecked
    And the "MightyCraft Hardware" checkbox should be visible and unchecked
    When the user clicks the "ForgeFlex Tools" checkbox
    Then the "ForgeFlex Tools" checkbox should be checked
    Then the "MightyCraft Hardware" checkbox should remain unchecked

  # covers: TC-0105, TC-0106
  Scenario: Selecting two brands combines both filters and deselecting one leaves the remaining brand selected
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the "ForgeFlex Tools" checkbox should be unchecked
    And the "MightyCraft Hardware" checkbox should be unchecked
    When the user clicks the "ForgeFlex Tools" checkbox
    Then the "ForgeFlex Tools" checkbox should be checked
    When the user clicks the "MightyCraft Hardware" checkbox
    Then the "MightyCraft Hardware" checkbox should be checked
    And both "ForgeFlex Tools" and "MightyCraft Hardware" checkboxes should be checked
    When the user clicks the "ForgeFlex Tools" checkbox
    Then the "MightyCraft Hardware" checkbox should remain checked

  # covers: TC-0109
  Scenario: Moving the price range to the full scale shows products across the full price range
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the price range selected values should be "1" and "100"
    When the user presses "ArrowLeft" on the "ngx-slider" slider
    Then the selected upper value should remain visible
    When the user presses "End" on the "ngx-slider-max" slider
    Then the selected lower value should be shown as "0"
    And the selected upper value should be shown as "200"
    Then visible product cards should show prices within "$0" and "$200"

  @negative
  # covers: TC-0110, TC-0118
  Scenario: The price range slider prevents invalid overlapping or inverted ranges
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the price range selected values should be "1" and "100"
    When the user presses "End" on the "ngx-slider" slider
    Then the product list should remain visible
    When the user presses "Home" on the "ngx-slider-max" slider
    Then the selected upper value should not become lower than the selected lower value
    And the slider should still show a valid price range
    Then no application error should be shown

  # covers: TC-0111, TC-0112
  Scenario: The sustainability checkbox filters to ECO products and can be turned off again
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the "Show only eco-friendly products" checkbox should be visible and unchecked
    And the product list should be visible
    When the user clicks the "Show only eco-friendly products" checkbox
    Then the "Show only eco-friendly products" checkbox should be checked
    And visible product cards should show the "ECO" label, such as "Wood Saw ECO" if present
    When the user clicks the "Show only eco-friendly products" checkbox
    Then the "Show only eco-friendly products" checkbox should be unchecked
    Then the eco-friendly-only restriction should be removed and non-ECO products can be visible again, such as "Combination Pliers" if present

  # covers: TC-0113
  Scenario: Combining a category filter with a brand filter keeps both filters selected
    When the user clicks "Practice Software Testing - Toolshop"
    Then the "Practice Software Testing - Toolshop" screen should be shown
    And the "Hand Tools" checkbox should be unchecked
    And the "ForgeFlex Tools" checkbox should be unchecked
    When the user clicks the "Hand Tools" checkbox
    Then the "Hand Tools" checkbox should be checked
    And the "Hammer", "Hand Saw", "Wrench", "Screwdriver", "Pliers", "Chisels", and "Measures" checkboxes should be checked
    When the user clicks the "ForgeFlex Tools" checkbox
    Then the "ForgeFlex Tools" checkbox should be checked
    Then the "Hand Tools" checkbox should remain checked
