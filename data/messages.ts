/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-05-08
 * @updated   2026-11-13
 */

export const MESSAGES = {
  AUTH: {
    USERNAME_REQUIRED: 'Epic sadface: Username is required',
    PASSWORD_REQUIRED: 'Epic sadface: Password is required',
    CREDENTIALS_MISMATCH:
      'Epic sadface: Username and password do not match any user in this service',
  },
  SEARCH: {
    SEARCH_LABEL: 'Search',
    NO_PRODUCTS: 'There are no products found.',
    SEARCHED_FOR_PREFIX: 'Searched for:',
    PRODUCTS_FOUND_FOR: 'products found for',
    HOME_LINK: 'Home',
    ERROR_STACK_TRACE: 'stack trace',
    ERROR_UNCAUGHT: 'uncaught',
    ERROR_INTERNAL_SERVER: 'internal server error',
  },
  FILTERS: {
    TOOLSHOP: 'Practice Software Testing - Toolshop',
    CATEGORIES_GROUP: 'Categories',
    BRANDS_GROUP: 'Brands',
    BRAND_HEADING: 'By brand:',
    HAND_TOOLS: 'Hand Tools',
    HAMMER: 'Hammer',
    HAND_SAW: 'Hand Saw',
    WRENCH: 'Wrench',
    SCREWDRIVER: 'Screwdriver',
    PLIERS: 'Pliers',
    CHISELS: 'Chisels',
    MEASURES: 'Measures',
    POWER_TOOLS: 'Power Tools',
    GRINDER: 'Grinder',
    SANDER: 'Sander',
    SAW: 'Saw',
    DRILL: 'Drill',
    OTHER: 'Other',
    TOOL_BELTS: 'Tool Belts',
    STORAGE_SOLUTIONS: 'Storage Solutions',
    WORKBENCH: 'Workbench',
    SAFETY_GEAR: 'Safety Gear',
    FASTENERS: 'Fasteners',
    FORGEFLEX: 'ForgeFlex Tools',
    MIGHTYCRAFT: 'MightyCraft Hardware',
    ECO_ONLY: 'Show only eco-friendly products',
    ECO_LABEL: 'ECO',
    SLIDER_LOWER: 'ngx-slider',
    SLIDER_UPPER: 'ngx-slider-max',
    PRICE_UPPER_DEFAULT: '100',
    PRICE_MIN: '0',
    PRICE_MAX: '200',
  },
} as const;
