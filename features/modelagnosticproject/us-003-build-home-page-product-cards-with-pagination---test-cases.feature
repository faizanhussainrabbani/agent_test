@userReviewed @automationReady @regression
Feature: US-003 Build Home Page Product Cards With Pagination

  Background:
    Given the product catalogue contains more than nine products
    And the user is on the home page at "https://practicesoftwaretesting.com"
    And the home page has fully loaded

  # source: TC-0057
  @US-003 @P1
  Scenario: Home Page Displays Exactly Nine Product Cards Per Page
    Given the first page product card grid is visible
    When the user counts the visible product cards on the first page
    Then exactly 9 product cards are displayed

  # source: TC-0058
  @US-003 @P1
  Scenario: Each Product Card Displays Picture, Name, Price, and CO₂ Rating
    Given the first page product card grid is visible
    When the user inspects each visible product card on the first page
    Then each visible product card shows a rendered product image
    And each visible product card shows product name text
    And each visible product card shows a price value with a currency symbol
    And each visible product card shows a CO₂ rating letter in the range "A" through "E"

  # source: TC-0059
  @US-003 @P1
  Scenario: Pagination Controls Are Visible Below Product Cards
    Given the first page product card grid is visible
    When the user scrolls to the bottom of the product card grid
    Then pagination controls are visible below the product cards

  # source: TC-0060
  @US-003 @P1
  Scenario: Clicking a Page Number Navigates to the Correct Page and Displays New Products
    Given the first page product card grid is visible
    When the user records the product names displayed on page 1
    And the user clicks the page number "2" in the pagination controls
    Then page 2 product cards are displayed
    And up to 9 product cards are displayed on page 2
    When the user records the product names displayed on page 2
    Then no product name from page 1 appears on page 2

  # source: TC-0061
  @US-003 @P1
  Scenario: Product Cards on Page 2 Also Show All Required Card Elements
    Given the first page product card grid is visible
    When the user clicks the page number "2" in the pagination controls
    Then page 2 product cards are displayed
    When the user inspects each visible product card on page 2
    Then each visible product card shows a rendered product image
    And each visible product card shows product name text
    And each visible product card shows a price value with a currency symbol
    And each visible product card shows a CO₂ rating letter in the range "A" through "E"

  # source: TC-0062
  @US-003 @P1
  Scenario: CO₂ Rating Values Are Constrained to Valid Range A Through E
    Given the first page product card grid is visible
    When the user reads the CO₂ rating value on each of the 9 visible product cards
    Then each CO₂ rating value is one of "A", "B", "C", "D", or "E"
    And no product card shows a missing CO₂ rating value
    And no product card shows a CO₂ rating value outside "A" through "E"

  # source: TC-0064
  @US-003
  Scenario: Navigating Back to Page 1 from Page 2 Restores Original Products
    Given the first page product card grid is visible
    When the user records the product names displayed on page 1
    And the user clicks the page number "2" in the pagination controls
    Then page 2 product cards are displayed
    When the user clicks the page number "1" in the pagination controls
    Then page 1 product cards are displayed
    And the same 9 product names from the initial page 1 load are displayed

  # source: TC-0065
  @US-003 @P1
  Scenario: Home Page Product Cards Are Visible Without Signing In
    Given the visitor has no active session cookies for the shop
    When the visitor opens the home page at "https://practicesoftwaretesting.com"
    Then 9 product cards are visible
    And each visible product card shows a rendered product image
    And each visible product card shows product name text
    And each visible product card shows a price value with a currency symbol
    And each visible product card shows a CO₂ rating letter in the range "A" through "E"
    And pagination controls are visible below the product cards
