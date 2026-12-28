import { Static, Type } from "typebox";

import {
  backendBrandingTexts,
  brandingColors,
  brandingImages,
  currency,
  defaultLanguage,
  frontendBrandingTexts,
  frontendNames,
  logoPath,
  oidcEnabled,
  timezone,
} from "./attributes";

export { BRANDING_FAVICON_MAX_LENGTH, BRANDING_IMAGE_DATA_URL_PATTERN, BRANDING_LOGO_MAX_LENGTH } from "./attributes";

/** Branding settings visible to the frontend. */
export const frontendBrandingSettings = Type.Interface([frontendBrandingTexts, brandingColors], {});

/** Editable branding settings. */
export const brandingSettings = Type.Interface(
  [frontendBrandingTexts, backendBrandingTexts, brandingColors, brandingImages],
  {},
);

/** All editable branding keys. */
export const brandingKeys = Object.keys(brandingSettings.properties) as (keyof BrandingSettings)[];

/** Settings visible to all users. */
export const frontendSettings = Type.Object({
  branding: frontendBrandingSettings,
  logoPath,
  timezone,
  defaultLanguage,
  currency,
  frontendNames,
  oidcEnabled,
});

/** Response schema for fetching settings as an admin. */
export const adminSettings = Type.Object({
  branding: brandingSettings,
  timezone,
  defaultLanguage,
  currency,
  frontendNames,
  oidcEnabled,
  hasEnvVariables: Type.Array(Type.String(), {
    description:
      "The names of environment variables that have been migrated to the settings and should be removed from the environment.",
  }),
  saved: Type.Boolean({
    description: "Whether the settings have been saved by an admin. False if they are only imported from defaults.",
  }),
});

/** Request body for updating settings. Only includes editable settings. */
export const settingsUpdateBody = Type.Object({
  branding: brandingSettings,
  timezone,
  defaultLanguage,
});

/** Branding settings visible to the frontend. */
export type FrontendBrandingSettings = Static<typeof frontendBrandingSettings>;
/** Editable branding settings, as stored. `null` always means "use the default". */
export type BrandingSettings = Static<typeof brandingSettings>;
/** Settings visible to all users. */
export type FrontendSettings = Static<typeof frontendSettings>;
/** Response schema for fetching or updating settings as an admin. */
export type AdminSettings = Static<typeof adminSettings>;
/** Request body for updating settings. Only includes editable settings. */
export type SettingsUpdateBody = Static<typeof settingsUpdateBody>;
/** Leaf key names of all settings, as present in the audit log. */
export type FlatSettingsKey = keyof AdminSettings | keyof BrandingSettings;
