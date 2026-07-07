export const CURRENCIES = {
  HKD: { code: "HKD", symbol: "HK$", label: "Hong Kong dollar" },
  CNY: { code: "CNY", symbol: "¥", label: "Chinese yuan" },
  USD: { code: "USD", symbol: "US$", label: "US dollar" },
  SGD: { code: "SGD", symbol: "S$", label: "Singapore dollar" },
  CAD: { code: "CAD", symbol: "CA$", label: "Canadian dollar" },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;

export const CURRENCY_CODES = Object.keys(CURRENCIES) as CurrencyCode[];

export const DEFAULT_CURRENCY: CurrencyCode = "CAD";

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && value in CURRENCIES;
}

export function toCurrencyCode(value: unknown): CurrencyCode {
  return isCurrencyCode(value) ? value : DEFAULT_CURRENCY;
}
