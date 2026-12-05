import { useCallback, useMemo } from "react";

import { useTranslation } from "react-i18next";

import { useTimezone } from "../modules/settings";

/** Returns a formatter for event dates like "31.12.2024". */
export function useEventDateFormatter(): Intl.DateTimeFormat {
  const { t } = useTranslation();
  const locale = t("dateFormat.locale");
  const timeZone = useTimezone();
  return useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "numeric",
        year: "numeric",
        hour12: false,
        timeZone,
      }),
    [locale, timeZone],
  );
}

/** Returns a formatter for event datetimes like "su 31.12.2024 23:59". */
export function useEventDateTimeFormatter(): Intl.DateTimeFormat {
  const { t } = useTranslation();
  const locale = t("dateFormat.locale");
  const timeZone = useTimezone();
  return useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: "short",
        day: "numeric",
        month: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "numeric",
        hour12: false,
        timeZone,
      }),
    [locale, timeZone],
  );
}

/** Returns a formatter for seconds-accurate datetimes like "31.12.2024 23:59:59". */
export function useActionDateTimeFormatter(): Intl.DateTimeFormat {
  const { t } = useTranslation();
  const locale = t("dateFormat.locale");
  const timeZone = useTimezone();
  return useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hour12: false,
        timeZone,
      }),
    [locale, timeZone],
  );
}

/** Returns a formatter for the milliseconds of a time. */
export function useMillisecondsDateTimeFormatter(): Intl.DateTimeFormat {
  const { t } = useTranslation();
  const locale = t("dateFormat.locale");
  return useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        fractionalSecondDigits: 3,
      }),
    [locale],
  );
}

export function useDurationFormatter(): (ms: number) => string {
  const { t } = useTranslation();
  return useCallback(
    (ms) => {
      const sec = ms / 1000;
      if (sec < 120) return t("duration.secs", { count: Math.floor(sec) });
      if (sec < 3600 + 60 - 1) return t("duration.mins", { count: Math.floor(sec / 60) });
      if (sec < 86400 + 3600 - 1) return t("duration.hours", { count: Math.floor(sec / 3600) });
      return t("duration.days", { count: Math.floor(sec / 86400) });
    },
    [t],
  );
}
