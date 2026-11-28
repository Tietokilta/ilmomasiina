import { Static, Type } from "typebox";

import { brandingSettings, frontendBrandingSettings } from "../branding";

const timezone = Type.String({
  minLength: 1,
  maxLength: 64,
  description: "IANA time zone used for displaying dates, e.g. Europe/Helsinki.",
});

const defaultLanguage = Type.String({
  minLength: 1,
  maxLength: 8,
  description: "Default language for new events, emails and the user interface, e.g. fi.",
});

const currency = Type.String({
  description: "ISO 4217 currency code used for payments. Only configurable via environment variables.",
});

const frontendNames = Type.Array(Type.String(), {
  description: "Names of the configured frontends. Only configurable via environment variables.",
});

/** Settings visible to all users. */
export const frontendSettings = Type.Object({
  branding: frontendBrandingSettings,
  timezone,
  defaultLanguage,
  currency,
  frontendNames,
});

/** Response schema for fetching settings as an admin. */
export const adminSettingsResponse = Type.Object({
  branding: brandingSettings,
  timezone,
  defaultLanguage,
  currency,
  frontendNames,
  hasEnvVariables: Type.Boolean({
    description: "Whether any environment variables that can be migrated to the settings are still configured.",
  }),
});

/** Request body for updating settings. Only includes editable settings. */
export const settingsUpdateBody = Type.Object({
  branding: brandingSettings,
  timezone,
  defaultLanguage,
});

/** Settings visible to all users. */
export type FrontendSettings = Static<typeof frontendSettings>;
/** Response schema for fetching or updating settings as an admin. */
export type AdminSettings = Static<typeof adminSettingsResponse>;
/** Request body for updating settings. Only includes editable settings. */
export type SettingsUpdateBody = Static<typeof settingsUpdateBody>;
