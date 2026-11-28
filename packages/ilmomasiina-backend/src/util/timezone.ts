import moment from "moment-timezone";

/** Checks that a time zone is known to both moment (used in emails) and Intl (used in the frontend). */
export function isValidTimezone(timezone: string): boolean {
  if (!moment.tz.zone(timezone)) return false;
  try {
    // eslint-disable-next-line no-new -- throws on unknown time zones
    new Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}
