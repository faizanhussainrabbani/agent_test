@userReviewed @automationReady @regression
Feature: Build Login Page With Email And Password Inputs And Login Button

  # Test data:
  #   {{existingCustomerEmailAddress}}: "Email", the email address of an existing customer account
  #   {{existingCustomerPassword}}: "Password", the correct password for the existing customer account
  #   {{existingCustomerName}}: the name displayed in the header for the existing customer account
  #   {{existingAdministratorEmailAddress}}: "Email", the email address of an existing administrator account
  #   {{existingAdministratorPassword}}: "Password", the correct password for the existing administrator account
  #   {{validEmailAddressForPasswordValidation}}: "Email", a syntactically valid email address
  #   {{nonexistentAccountEmailAddress}}: "Email", a valid-format email address with no associated account
  #   {{nonEmptyPassword}}: "Password", any non-empty password text
  #   {{incorrectPassword}}: "Password", an incorrect password for the invalid login attempt
  #   {{malformedEmailAddress}}: "Email", not a valid email format (for example "notanemail")

  Background:
    Given the user is on the login page

  # source: TC-0043, TC-0044
  @US-001 @P1
  Scenario Outline: Log in with valid <accountType> credentials
    When the user enters "<email>" in the "Email" field
    And the user enters "<password>" in the "Password" field
    And the user clicks the "Login" button
    Then the user is redirected to the "<destination>" page
    And <signedInEvidence>

    Examples:
      | accountType   | email                                 | password                          | destination     | signedInEvidence                                      |
      | customer      | {{existingCustomerEmailAddress}}      | {{existingCustomerPassword}}      | My Account      | the page header displays "{{existingCustomerName}}"   |
      | administrator | {{existingAdministratorEmailAddress}} | {{existingAdministratorPassword}} | admin dashboard | the "admin dashboard" page is displayed               |

  # source: TC-0045
  @US-001 @P1
  Scenario: Show email validation when login is attempted with empty fields
    When the user leaves the "Email" field empty
    And the user leaves the "Password" field empty
    And the user clicks the "Login" button
    Then the page displays the validation message "Email is required" for the "Email" field

  # source: TC-0046
  @US-001 @P1
  Scenario: Show password validation when login is attempted without a password
    When the user enters "{{validEmailAddressForPasswordValidation}}" in the "Email" field
    And the user leaves the "Password" field empty
    And the user clicks the "Login" button
    Then the page displays the validation message "Password is required" for the "Password" field

  # source: TC-0047, TC-0048
  @US-001 @P1
  Scenario Outline: Show invalid credentials error for <case>
    When the user enters "<email>" in the "Email" field
    And the user enters "<password>" in the "Password" field
    And the user clicks the "Login" button
    Then the page displays the error message "Invalid email or password"
    And the user remains on the login page

    Examples:
      | case                         | email                              | password              |
      | an email with no account     | {{nonexistentAccountEmailAddress}} | {{nonEmptyPassword}}  |
      | a valid email format attempt | {{nonexistentAccountEmailAddress}} | {{incorrectPassword}} |

  # source: TC-0049
  @US-001 @P1
  Scenario: Required account links are visible on the login page
    When the user views the login page
    Then the "Sign in with Google" link or button is visible
    And the "Register your account" link is visible
    And the "Forgot your Password?" link is visible

  # source: TC-0050
  @US-001 @P1
  Scenario: Required login form controls are visible
    When the user views the login form
    Then the "Email" input field is visible
    And the "Password" input field is visible
    And the "Login" button is visible

  # source: TC-0051
  @US-001 @P1
  Scenario: Register your account link redirects to registration page
    When the user clicks the "Register your account" link
    Then the user is redirected to the account registration page

  # source: TC-0053
  @US-001
  Scenario: Login attempt with malformed email format is rejected
    When the user enters "{{malformedEmailAddress}}" in the "Email" field
    And the user enters "{{nonEmptyPassword}}" in the "Password" field
    And the user clicks the "Login" button
    Then the page displays an email format validation message or the error message "Invalid email or password"
    And the user remains on the login page

  # source: TC-0054
  @US-001 @P1
  Scenario: Both empty login fields show both validation messages
    When the user leaves the "Email" field empty
    And the user leaves the "Password" field empty
    And the user clicks the "Login" button
    Then the page displays the validation message "Email is required" for the "Email" field
    And the page displays the validation message "Password is required" for the "Password" field

  # source: TC-0055
  @US-001 @P1
  Scenario: Sign out ends the authenticated customer session
    When the user enters "{{existingCustomerEmailAddress}}" in the "Email" field
    And the user enters "{{existingCustomerPassword}}" in the "Password" field
    And the user clicks the "Login" button
    Then the user is redirected to the "My Account" page
    And the page header displays "{{existingCustomerName}}"
    When the user clicks "{{existingCustomerName}}" in the header
    And the user clicks "Sign out"
    Then the page header does not display "{{existingCustomerName}}"
    And the user is returned to the login page or home page
