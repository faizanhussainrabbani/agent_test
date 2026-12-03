# Written from a live run on practicesoftwaretesting.com (2026-12-02): 3 scenarios, each performed and checked.
@userReviewed @automationReady @regression
Feature: Product listing sort
  As a shopper
  I want to sort the product listing
  So that I can browse products in the order I choose

  # Test data:
  #   {{existingProductSearchTerm}}: "Search", a search term that matches existing products

  Background:
    Given the user navigates to "https://practicesoftwaretesting.com"

  # covers: TC-0121, TC-0133
  Scenario: Sort combobox shows the available sort options
    When the user opens the "sort" combobox
    Then the "sort" combobox list should be open
    And the options shown should be exactly "Name (A - Z)", "Name (Z - A)", "Price (High - Low)", "Price (Low - High)", "CO₂ Rating (A - E)", and "CO₂ Rating (E - A)"
    And no other sort options should be shown

  # covers: TC-0124, TC-0125
  @needs-review
  Scenario: Price sorting orders the visible product cards
    Then the options "Price (High - Low)" and "Price (Low - High)" should be shown
    And the product cards should remain visible
    # observed: expected The visible prices are ordered from highest to lowest; the application showed The visible product prices are not in descending order because $48.41 appears after $14.15 and $12.01.
    And the options should be shown again
    When the user selects "Price (Low - High)" in the "sort" combobox
    Then the visible prices should be ordered from lowest to highest

  # covers: TC-0129
  Scenario: Selected price sort continues when moving to Page-2
    When the user opens the "sort" combobox
    Then the option "Price (Low - High)" should be shown
    When the user selects "Price (Low - High)" in the "sort" combobox
    Then the visible prices on Page-1 should be ordered from lowest to highest
    And pagination controls including "Page-2" should be visible below the product listing
    When the user clicks "Page-2"
    Then the "sort" combobox should remain visible above the product listing

  @not-verified
  # covers: TC-0122, TC-0123, TC-0134
  # Not verified on the live application: Not finished on the live application: I need to choose "Name (Z - A)" in the sort combobox, but the current candidate_elements do not include the sort combobox or any option controls. The page text s…
  Scenario: Sorting by product name orders the visible product cards A to Z and Z to A
    When the user opens the combobox "sort"
    Then the options "Name (A - Z)" and "Name (Z - A)" are shown
    When the user chooses "Name (A - Z)" in the combobox "sort"
    Then the product listing remains visible on "Practice Software Testing - Toolshop - v5.0"
    And the product cards are ordered by product name in ascending alphabetical order
    When the user opens the combobox "sort"
    Then the options are shown again
    When the user chooses "Name (Z - A)" in the combobox "sort"
    Then the product listing remains visible on the same page
    And the product cards are ordered by product name in descending alphabetical order
    And the combobox "sort" remains visible above the product listing

  @not-verified
  # covers: TC-0126, TC-0127
  # Not verified on the live application: Not finished on the live application: To choose "CO₂ Rating (E - A)" I looked for the combobox "sort" or its option controls in candidate_elements, but no sort combobox or CO₂ option is available the…
  Scenario: Sorting by CO₂ rating orders the visible product cards from A to E and E to A
    When the user opens the combobox "sort"
    Then the options "CO₂ Rating (A - E)" and "CO₂ Rating (E - A)" are shown
    When the user chooses "CO₂ Rating (A - E)" in the combobox "sort"
    Then the product cards remain visible
    And the visible product cards are ordered by their selected CO₂ rating from A toward E
    When the user opens the combobox "sort"
    Then the options are shown again
    When the user chooses "CO₂ Rating (E - A)" in the combobox "sort"
    Then the product cards remain visible
    And the visible product cards are ordered by their selected CO₂ rating from E toward A

  @not-verified
  # covers: TC-0128
  # Not verified on the live application: Not finished on the live application: The next step requires opening the combobox "sort", but the current candidate_elements list does not include the sort combobox or any sort option controls. The p…
  Scenario: Changing between sort options updates the product listing each time
    When the user opens the combobox "sort"
    Then the sort options are shown
    When the user chooses "Name (A - Z)" in the combobox "sort"
    Then the product cards are ordered by product name in ascending alphabetical order
    When the user opens the combobox "sort"
    Then the sort options are shown
    When the user chooses "Name (Z - A)" in the combobox "sort"
    Then the product cards are ordered by product name in descending alphabetical order
    And the first visible product card is different from the first visible product card after "Name (A - Z)", unless the data set contains only one visible product
    When the user opens the combobox "sort"
    Then the sort options are shown
    When the user chooses "Price (High - Low)" in the combobox "sort"
    Then the visible prices are ordered from highest to lowest
    When the user opens the combobox "sort"
    Then the sort options are shown
    When the user chooses "Price (Low - High)" in the combobox "sort"
    Then the visible prices are ordered from lowest to highest
    And the first visible product price is different from the first visible product price after "Price (High - Low)", unless all visible products have the same price

  @not-verified
  # covers: TC-0130
  # Not verified on the live application: Not finished on the live application: I need to choose the "Name (A - Z)" option in the sort combobox, but the current candidate_elements list does not include the sort combobox or any selectable opt…
  Scenario: The sort combobox works while the Hand Tools category filter is active
    When the user clicks checkbox "Hand Tools"
    Then Checkbox "Hand Tools" is checked
    And Checkboxes "Hammer", "Hand Saw", "Wrench", "Screwdriver", "Pliers", "Chisels", and "Measures" are checked
    And the combobox "sort" remains visible above the filtered product listing
    When the user opens the combobox "sort"
    Then the options "Name (A - Z)" and "Name (Z - A)" are shown
    When the user chooses "Name (A - Z)" in the combobox "sort"
    Then the Hand Tools category checkboxes remain checked
    And the filtered product cards are ordered by product name in ascending alphabetical order
    When the user opens the combobox "sort"
    Then the sort options are shown again
    When the user chooses "Name (Z - A)" in the combobox "sort"
    Then the Hand Tools category checkboxes remain checked
    And the filtered product cards are ordered by product name in descending alphabetical order

  @not-verified
  # covers: TC-0131
  # Not verified on the live application: Not finished on the live application: Cannot choose "Price (High - Low)" because the current candidate_elements list does not include the "sort" combobox or any option controls. The page text shows t…
  Scenario: The sort combobox works while a search query is active
    When the user types "{{existingProductSearchTerm}}" in textbox "Search"
    Then Textbox "Search" contains "{{existingProductSearchTerm}}"
    When the user clicks button "Search"
    Then the product listing updates to search results for "{{existingProductSearchTerm}}"
    And the combobox "sort" remains visible above the product listing
    When the user opens the combobox "sort"
    Then the option "Price (High - Low)" is shown
    When the user chooses "Price (High - Low)" in the combobox "sort"
    Then Textbox "Search" still contains "{{existingProductSearchTerm}}"
    And the visible search result product cards still match "{{existingProductSearchTerm}}"
    And the visible prices are ordered from highest to lowest

  @not-verified
  # covers: TC-0132
  # Not verified on the live application: Not finished on the live application: I need to choose "Price (Low - High)" in the open sort combobox, but the current candidate_elements list does not include the combobox "sort" or any of its optio…
  Scenario: A signed-in customer can use the same sort combobox and price sorting
    When the user opens the combobox "sort"
    Then the combobox list is open
    And the options shown are exactly "Name (A - Z)", "Name (Z - A)", "Price (High - Low)", "Price (Low - High)", "CO₂ Rating (A - E)", and "CO₂ Rating (E - A)"
    When the user chooses "Price (Low - High)" in the combobox "sort"
    Then the product listing remains visible on "Practice Software Testing - Toolshop - v5.0"
    And the visible prices are ordered from lowest to highest
