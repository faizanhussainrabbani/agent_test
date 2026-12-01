/** Search terms the product search tests type. They must match the seeded catalogue, so they are fixed. */
export const SEARCH_TERMS = {
  pliers: 'pliers',
  uppercasePliers: 'PLIERS',
  titleCasePliers: 'Pliers',
  hammer: 'Hammer',
  screwdriver: 'Screwdriver',
  singleCharacter: 'a',
  // appears in the description of some products, never in a product name
  nonNameAttribute: 'vanadium',
  // matches no product name
  nonexistent: 'xyznonexistentproduct123',
  specialCharacters: '<script>alert(1)</script>',
} as const;

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Matches any text that contains `term`, ignoring case. */
export function termPattern(term: string): RegExp {
  return new RegExp(escapeRegExp(term), 'i');
}
