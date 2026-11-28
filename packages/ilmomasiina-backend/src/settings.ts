import moment from "moment-timezone";

import type { AdminSettings, BrandingSettings } from "@tietokilta/ilmomasiina-models";
import config from "./config";
import { knownLanguages } from "./i18n";
import { Setting, StoredSettings } from "./models/setting";
import createCache from "./util/cache";

/** Loads all stored settings. Updates must call `invalidate()` after committing. */
export const getStoredSettings = createCache({
  maxAgeMs: 15000,
  logName: "settingsCached",
  get: () => Setting.getStored(),
});

/** Returns the stored branding settings. All nulls mean "use defaults". */
export async function getBranding(): Promise<BrandingSettings> {
  return (await getStoredSettings()).branding;
}

/** Returns the time zone used for displaying dates. */
export async function getTimezone(): Promise<string> {
  return (await getStoredSettings()).timezone;
}

/** Returns the default language for the site. */
export async function getDefaultLanguage(): Promise<string> {
  return (await getStoredSettings()).defaultLanguage;
}

/** Checks that a language has translations available. */
export function isKnownLanguage(language: string): boolean {
  return (knownLanguages as string[]).includes(language);
}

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

/** Combines stored settings with env-only settings. Routes for non-admins filter the result via their response schemas. */
export function addEnvSettings(stored: StoredSettings): AdminSettings {
  return {
    ...stored,
    currency: config.currency,
    // List the default frontend first, as it is the default choice in the editor.
    frontendNames: ["default", ...Object.keys(config.frontends).filter((name) => name !== "default")],
    hasEnvVariables: config.hasSettingsEnvVariables,
  };
}
