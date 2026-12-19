/**
 * Money helpers. All amounts in this app are integer cents (Motoko `Int`).
 * Never do arithmetic on formatted strings — parse to cents first.
 */

const CURRENCY = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format integer cents as `$1,234.50`. Handles negatives as `-$12.00`. */
export function formatCents(cents: bigint | number): string {
  const value = typeof cents === "bigint" ? Number(cents) : cents;
  if (!Number.isFinite(value)) return "$0.00";
  return CURRENCY.format(value / 100);
}

/**
 * Parse a typed amount (`"1,234.50"`, `"$1234.5"`, `"12"`) back to integer
 * cents. Returns `null` when the input is not a valid amount.
 */
export function parseCents(input: string): bigint | null {
  const cleaned = input.replace(/[$,\s]/g, "").trim();
  if (cleaned === "" || cleaned === "-") return null;
  if (!/^-?\d*(\.\d{0,2})?$/.test(cleaned)) return null;
  const negative = cleaned.startsWith("-");
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  const paddedFraction = `${fraction}00`.slice(0, 2);
  const cents = BigInt(whole || "0") * 100n + BigInt(paddedFraction);
  return negative ? -cents : cents;
}

/** Render cents as a plain editable string without the currency symbol. */
export function centsToInput(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}
