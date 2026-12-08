/**
 * Meta returns budgets as integers in the currency's smallest unit (e.g. cents).
 * Most currencies have 2 decimals; a few have none.
 */
const ZERO_DECIMAL = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);

export function minorUnitFactor(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100;
}

export function formatMinor(amountMinor: number, currency: string): string {
  const factor = minorUnitFactor(currency);
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: factor === 1 ? 0 : 2,
      maximumFractionDigits: factor === 1 ? 0 : 2,
    }).format(amountMinor / factor);
  } catch {
    return `${(amountMinor / factor).toFixed(factor === 1 ? 0 : 2)} ${currency}`;
  }
}
