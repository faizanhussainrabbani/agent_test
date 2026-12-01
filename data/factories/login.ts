function suffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function uniqueNonexistentEmail(): string {
  return `nobody.${suffix()}@example.com`;
}

export function uniqueValidEmail(): string {
  return `valid.${suffix()}@example.com`;
}

export function uniqueMalformedEmail(): string {
  return `notanemail${suffix()}`;
}

export function uniqueNonEmptyPassword(): string {
  return `Pw-${suffix()}-1!`;
}

export function uniqueIncorrectPassword(): string {
  return `Wrong-${suffix()}-1!`;
}
