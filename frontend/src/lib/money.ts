// Money is integer cents everywhere; it is only turned into a string at render time.

const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export function formatPrice(cents: number): string {
  return euro.format(cents / 100);
}

/** Whole-number discount, e.g. old 4599 / new 2459 → 47. */
export function discountPercent(oldCents: number, newCents: number): number {
  return Math.round((1 - newCents / oldCents) * 100);
}

/** "12.5" (euros, typed by a user) → 1250 cents; empty or invalid → null. */
export function eurosToCents(input: string): number | null {
  const value = Number(input.replace(",", "."));
  if (input.trim() === "" || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

/** 1250 → "12.5" for showing cents back in an input field. */
export function centsToEuros(cents: number): string {
  return String(cents / 100);
}
