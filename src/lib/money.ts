import { intlLocale, type Locale } from "@/lib/i18n";

/** "2 500 Kč" / "CZK 2,500" for an amount in a currency. */
export function fmtMoney(amount: number | null | undefined, currency: string, locale: Locale): string {
  if (amount == null) return "";
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}
