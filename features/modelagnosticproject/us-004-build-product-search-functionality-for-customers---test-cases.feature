@userReviewed @automationReady @regression
Feature: Build Product Search Functionality For Customers

  # Test data:
  #   {{productNameSearchTermPliers}}: "Search", a product-name term for pliers results
  #   {{nonexistentProductSearchTerm}}: "Search", a term guaranteed to match no product name (for example "xyznonexistentproduct123")
  #   {{nonNameProductAttributeSearchTerm}}: "Search", a word that appears only in a product description or brand and not in any product name
  #   {{productNameSearchTermHammer}}: "Search", a partial product-name term with at least two matching products
  #   {{uppercaseProductNameSearchTermPliers}}: "Search", the uppercase form of the pliers search term (for example "PLIERS")
  #   {{titleCaseProductNameSearchTermPliers}}: "Search", the title-case form of the pliers search term (for example "Pliers")
  #   {{productNameSearchTermScrewdriver}}: "Search", a product-name term for screwdriver results
  #   {{singleCharacterSearchTerm}}: "Search", a single character to match product names (for example "a")
  #   {{specialCharactersSearchTerm}}: "Search", the script-like special-character string from the source test (for example "<script>alert(1)</script>")
  #   {{existingCustomerEmailAddress}}: "Email", the email address of an existing customer account
  #   {{existingCustomerPassword}}: "Password", the documented password for the existing customer account

  Background:
    Given the user opens "https://practicesoftwaretesting.com"
    And the Toolshop home page is displayed

  # source: TC-0090
  @US-004 @P1
  Scenario: Search returns only matching products for a valid search term
    Given the "Search" input field is visible
    When the user enters "{{productNameSearchTermPliers}}" in the "Search" field
    And the user submits the search
    Then every displayed product card name contains "{{productNameSearchTermPliers}}" case-insensitively
    And no displayed product card has a name that does not contain "{{productNameSearchTermPliers}}" case-insensitively

  # source: TC-0091
  @US-004 @P1
  Scenario: Search with no matching products displays the correct empty-state message
    Given the "Search" input field is visible
    When the user enters "{{nonexistentProductSearchTerm}}" in the "Search" field
    And the user submits the search
    Then the product listing area displays "There are no products found."
    And no product cards are displayed

  # source: TC-0092
  @US-004 @P1
  Scenario: Search is scoped to product name only and does not match other attributes
    Given the "Search" input field is visible
    When the user enters "{{nonNameProductAttributeSearchTerm}}" in the "Search" field
    And the user submits the search
    Then no displayed product card is matched solely by product description or brand
    And the results area either displays "There are no products found." or displays only product cards whose names contain "{{nonNameProductAttributeSearchTerm}}" case-insensitively

  # source: TC-0093
  @US-004 @P1
  Scenario: Search with a partial product name returns all products whose names contain that substring
    Given the "Search" input field is visible
    When the user enters "{{productNameSearchTermHammer}}" in the "Search" field
    And the user submits the search
    Then every product whose name contains "{{productNameSearchTermHammer}}" case-insensitively is displayed in the results
    And no displayed product card has a name that does not contain "{{productNameSearchTermHammer}}" case-insensitively

  # source: TC-0094
  @US-004
  Scenario: Search input accepts and processes mixed-case search terms
    Given the "Search" input field is visible
    When the user enters "{{uppercaseProductNameSearchTermPliers}}" in the "Search" field
    And the user submits the search
    Then every displayed product card name contains "{{productNameSearchTermPliers}}" case-insensitively
    When the user records the displayed product card names
    And the user clears the "Search" field
    And the user enters "{{titleCaseProductNameSearchTermPliers}}" in the "Search" field
    And the user submits the search
    Then the same product card names are displayed as the previous search
    And every displayed product card name contains "{{productNameSearchTermPliers}}" case-insensitively

  # source: TC-0095
  @US-004
  Scenario: Clearing the search term and resubmitting restores the full product listing
    Given the user has searched for "{{productNameSearchTermPliers}}" and search results are displayed
    When the user clears the "Search" field
    And the user submits the empty search
    Then the full product catalogue is displayed
    And the product listing is paginated with nine product cards per page
    And the product listing area does not display "There are no products found."

  # source: TC-0096
  @US-004
  Scenario: Search results do not depend on the user being signed in
    Given the user is not signed in
    When the user enters "{{productNameSearchTermScrewdriver}}" in the "Search" field
    And the user submits the search
    Then matching product cards are displayed for "{{productNameSearchTermScrewdriver}}"
    When the user records the displayed product card names
    And the user signs in with "{{existingCustomerEmailAddress}}" and "{{existingCustomerPassword}}"
    And the user navigates to the Toolshop home page
    And the user enters "{{productNameSearchTermScrewdriver}}" in the "Search" field
    And the user submits the search
    Then the same product card names are displayed as the visitor search

  # source: TC-0097
  @US-004
  Scenario: Search with a single character returns all products whose names contain that character
    Given the "Search" input field is visible
    When the user enters "{{singleCharacterSearchTerm}}" in the "Search" field
    And the user submits the search
    Then the results area either displays "There are no products found." or displays only product cards whose names contain "{{singleCharacterSearchTerm}}" case-insensitively
    And no displayed product card has a name that does not contain "{{singleCharacterSearchTerm}}" case-insensitively

  # source: TC-0098
  @US-004
  Scenario: Search with special characters does not cause an application error
    Given the "Search" input field is visible
    When the user enters "{{specialCharactersSearchTerm}}" in the "Search" field
    And the user submits the search
    Then no JavaScript alert is shown
    And the page remains stable
    And the results area displays "There are no products found." or product cards
    And no application error or stack trace is shown

  # source: TC-0099
  @US-004 @P1
  Scenario: Search result cards display the correct product information
    Given the "Search" input field is visible
    When the user enters "{{productNameSearchTermHammer}}" in the "Search" field
    And the user submits the search
    Then every displayed product card name contains "{{productNameSearchTermHammer}}" case-insensitively
    And every displayed product card shows a product image
    And every displayed product card shows a product name
    And every displayed product card shows a price value
    And every displayed product card shows a CO₂ rating label from "A" to "E"
