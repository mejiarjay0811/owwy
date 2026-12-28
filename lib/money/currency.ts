import type { CurrencyCode } from "@/types/models";

export interface CurrencyInfo {
  code: CurrencyCode;
  symbol: string;
  name: string;
  /** Number of minor-unit digits (JPY has none). */
  decimals: number;
  /** Locale used for grouping and symbol placement. */
  locale: string;
  /**
   * Where the currency is spent, for a picker that lists several.
   *
   * This used to be a flag emoji. Flags are the worst of the emoji: a pair of
   * regional-indicator letters that Windows draws as the two letters, Linux
   * often as nothing, and every platform differently — and some of them carry
   * a politics no budget app wants a say in. The symbol is drawn beside this
   * instead, which is the glyph the currency actually has.
   */
  region: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  PHP: { code: "PHP", symbol: "₱", name: "Philippine Peso", decimals: 2, locale: "en-PH", region: "Philippines" },
  USD: { code: "USD", symbol: "$", name: "US Dollar", decimals: 2, locale: "en-US", region: "United States" },
  EUR: { code: "EUR", symbol: "€", name: "Euro", decimals: 2, locale: "en-IE", region: "Eurozone" },
  GBP: { code: "GBP", symbol: "£", name: "British Pound", decimals: 2, locale: "en-GB", region: "United Kingdom" },
  SGD: { code: "SGD", symbol: "S$", name: "Singapore Dollar", decimals: 2, locale: "en-SG", region: "Singapore" },
  AUD: { code: "AUD", symbol: "A$", name: "Australian Dollar", decimals: 2, locale: "en-AU", region: "Australia" },
  CAD: { code: "CAD", symbol: "C$", name: "Canadian Dollar", decimals: 2, locale: "en-CA", region: "Canada" },
  JPY: { code: "JPY", symbol: "¥", name: "Japanese Yen", decimals: 0, locale: "ja-JP", region: "Japan" },
};

export const CURRENCY_LIST: CurrencyInfo[] = Object.values(CURRENCIES);

export function getCurrency(code: CurrencyCode): CurrencyInfo {
  return CURRENCIES[code] ?? CURRENCIES.PHP;
}

export function minorFactor(code: CurrencyCode): number {
  return 10 ** getCurrency(code).decimals;
}
