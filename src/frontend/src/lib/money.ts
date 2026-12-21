/**
 * Money helpers. All amounts in this app are integer cents.
 * Never do arithmetic on formatted strings — parse to cents first.
 */

const WHOLE_NUMBER_FORMAT = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

const CURRENCY_SYMBOLS = {
  NPR: "Rs. ",
  INR: "₹",
  USD: "$",
} as const;

/** Format integer cents using the selected currency's familiar symbol. */
export function formatCents(
  cents: bigint,
  currency: keyof typeof CURRENCY_SYMBOLS = "USD",
): string {
  const sign = cents < 0n ? "-" : "";
  const absolute = cents < 0n ? -cents : cents;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${sign}${CURRENCY_SYMBOLS[currency]}${WHOLE_NUMBER_FORMAT.format(whole)}.${fraction}`;
}

/**
 * Parse a typed amount (`"1,234.50"`, `"$1234.5"`, `"12"`) back to integer
 * cents. Returns `null` when the input is not a valid amount.
 */
export function parseCents(input: string): bigint | null {
  const cleaned = input.replace(/Rs\.?|₹|\$|,|\s/gi, "").trim();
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
