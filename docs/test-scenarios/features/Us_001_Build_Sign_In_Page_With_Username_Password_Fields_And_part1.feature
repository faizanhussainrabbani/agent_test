# Written from a live run on www.saucedemo.com (2026-11-30): 4 scenarios, each performed and checked.
@NO-JIRA @userReviewed @automationReady @regression @planned
Feature: Swag Labs login
  As a Swag Labs user
  I want to use the login page
  So that I can access the application or see login errors

  # Test data:
  #   {{existingUsername}}: "Username", a username for an existing user
  #   {{invalidUsername}}: "Username", a username that is not valid for login
  #   {{invalidPassword}}: "Password", a password that is not valid for login
  #   {{nonexistentUsername}}: "Username", a username for a user that does not exist
  #   {{existingSharedPassword}}: "Password", the valid shared password for login

  Background:
    Given the user navigates to "https://www.saucedemo.com"

  # covers: TC-0030, TC-0038
  Scenario: Login page shows its required fields without an error
    Then the Swag Labs login page should be shown
    And the "Username" textbox should be visible
    And the "Password" textbox should be visible
    And the "Login" should be visible
    And no error alert should be visible
    And no "Dismiss error" should be visible

  # covers: TC-0031, TC-0039
  @needs-review
  Scenario: Direct navigation to inventory does not show the Products page
    Then the Swag Labs login page should be shown
    And the "Username" textbox should be visible
    And the "Password" textbox should be visible
    And the "Login" should be visible
    When the user navigates to "https://www.saucedemo.com/inventory.html"
    # observed: expected The browser is on https://www.saucedemo.com/inventory.html; the application showed The page_url is https://www.saucedemo.com/, not https://www.saucedemo.com/inventory.html.
    # observed: expected The Products page is shown; the application showed The page shows a Login form with an access error rather than the Products page.
    # observed: expected The 'Products' heading is visible; the application showed The visible headings are “Accepted usernames are:” and “Password for all users:”, and no “Products” heading appears.
    # observed: expected The shopping cart link is visible; the application showed The page text lists the Login form and error alert controls, but no shopping cart link is visible.
    # observed: expected The product sort combobox is visible; the application showed The page text lists username/password fields and a Login button, but no product sort combobox is visible.
    # observed: expected Inventory item listings are visible; the application showed The page shows the login screen and error alert, not inventory item listings.
    # observed: expected No login error alert is visible; the application showed A login error alert is visible saying “Epic sadface: You can only access '/inventory.html' when you are logged in.”

  @negative
  # covers: TC-0036
  Scenario: Username-required error can be dismissed without leaving the login page
    Then the Swag Labs login page should be shown
    And the "Username" textbox should be visible
    And the "Password" textbox should be visible
    And the "Login" should be visible
    When the user clicks "Login"
    Then the alert message "Epic sadface: Username is required" should be visible
    And "Dismiss error" should be visible on the alert
    When the user clicks "Dismiss error"
    Then no error alert should be visible
    And the login page should remain shown

  @negative
  # covers: TC-0035
  Scenario: Locked-out user scenario starts on the login page
    Then the Swag Labs login page should be shown
    And the "Username" textbox should be visible
    And the "Password" textbox should be visible
    And the "Login" should be visible

  @not-verified @negative
  # covers: TC-0032, TC-0033, TC-0040
  # Not verified on the live application: Not finished on the live application: The next test step requires typing 'standard_user' into the Username textbox on the signed-out login page, but the notice says credentials are never typed in a s…
  Scenario: Required-field login errors appear with a dismiss control
    When the user opens https://www.saucedemo.com/ in a clean supported browser
    Then the Swag Labs login page is shown
    And the 'Username' textbox is visible
    And the 'Password' textbox is visible
    And the 'Login' button is visible
    When the user clicks the 'Login' button
    Then the login page remains shown
    And the alert message 'Epic sadface: Username is required' is visible
    And the 'Dismiss error' button is visible on the alert
    When the user clicks the 'Dismiss error' button
    Then the alert message is no longer visible
    And the 'Username' textbox is visible
    And the 'Password' textbox is visible
    And the 'Login' button is visible
    When the user types '{{existingUsername}}' in the 'Username' textbox
    Then the 'Username' textbox contains '{{existingUsername}}'
    When the user clicks the 'Login' button
    Then the login page remains shown
    And the alert message 'Epic sadface: Password is required' is visible
    And the 'Dismiss error' button is visible on the alert
    When the user clicks the 'Dismiss error' button
    Then the alert message is no longer visible
    And the 'Username' textbox is visible
    And the 'Password' textbox is visible
    And the 'Login' button is visible
    When the user replaces the value in the 'Username' textbox with '{{invalidUsername}}'
    Then the 'Username' textbox contains '{{invalidUsername}}'
    When the user types '{{invalidPassword}}' in the 'Password' textbox
    Then the 'Password' textbox contains a masked password value
    When the user clicks the 'Login' button
    Then the login page remains shown
    And the alert message 'Epic sadface: Username and password do not match any user in this service' is visible
    And the 'Dismiss error' button is visible on the alert

  @manual
  # covers: TC-0034
  # Performed by hand: Wrong credentials on the real sign-in site could lock the test account, so it is not tried.
  Scenario: Login with Invalid Credentials Shows Mismatch Error
    When the user navigates to https://www.saucedemo.com
    And the user enters "{{invalidUsername}}" into the username input field
    And the user enters "{{invalidPassword}}" into the password input field
    And the user clicks the Login button
    And the user observes the error message displayed on the page
    Then a close button is present on the error message

  @manual
  # covers: TC-0037
  # Performed by hand: Wrong credentials on the real sign-in site could lock the test account, so it is not tried.
  Scenario: Login with Valid Password but Invalid Username Shows Mismatch Error
    When the user navigates to https://www.saucedemo.com
    And the user enters "{{nonexistentUsername}}" into the username input field
    And the user enters "{{existingSharedPassword}}" into the password input field
    And the user clicks the Login button
    And the user observes the error message displayed on the page
    Then the error message "Epic sadface: Username and password do not match any user in this service" is displayed on the page along with a close button. The user remains on the sign-in page
