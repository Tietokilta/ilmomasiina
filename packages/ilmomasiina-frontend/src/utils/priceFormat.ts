import { useTranslation } from "react-i18next";
import { lruMemoize } from "reselect";

import { useCurrency } from "../modules/settings";

const formatFactory = lruMemoize(
  (locale: string, currency: string, opts: Partial<Intl.NumberFormatOptions>) => {
    const formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      ...opts,
    });
    return (value: number) => formatter.format(value / 100);
  },
  { maxSize: 16 },
);

const defaultOpts: Partial<Intl.NumberFormatOptions> = {
  // minimumFractionDigits: 0 produces abominations like "$39.1", we prefer either two or zero decimals
  trailingZeroDisplay: "stripIfInteger",
};

/** Returns a price formatter for the given currency, or the configured currency if not given. */
export function usePriceFormatter(currency?: string | null) {
  const { t } = useTranslation();
  const locale = t("currencyFormat.locale");
  const defaultCurrency = useCurrency();

  return formatFactory(locale, currency ?? defaultCurrency, defaultOpts);
}

const decimalOpts: Partial<Intl.NumberFormatOptions> = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
};

/** Returns a two-decimal price formatter for the given currency, or the configured currency if not given. */
export function useDecimalPriceFormatter(currency?: string | null) {
  const { t } = useTranslation();
  const locale = t("currencyFormat.locale");
  const defaultCurrency = useCurrency();

  return formatFactory(locale, currency ?? defaultCurrency, decimalOpts);
}
