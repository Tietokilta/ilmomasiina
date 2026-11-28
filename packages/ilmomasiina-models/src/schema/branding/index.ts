import { Static, Type } from "typebox";

import { backendBrandingTexts, brandingThemeSettings, frontendBrandingTexts } from "./attributes";

export { BRANDING_FAVICON_MAX_LENGTH, BRANDING_IMAGE_DATA_URL_PATTERN, BRANDING_LOGO_MAX_LENGTH } from "./attributes";

/** Editable branding settings visible to the frontend. */
export const frontendBrandingSettings = Type.Interface([frontendBrandingTexts, brandingThemeSettings], {});

/** Editable branding settings. */
export const brandingSettings = Type.Interface(
  [frontendBrandingTexts, backendBrandingTexts, brandingThemeSettings],
  {},
);

/** Editable branding settings visible to the frontend. */
export type FrontendBrandingSettings = Static<typeof frontendBrandingSettings>;
/** Editable branding settings, as stored. `null` always means "use the default". */
export type BrandingSettings = Static<typeof brandingSettings>;

/** All editable branding keys. */
export const brandingKeys = Object.keys(brandingSettings.properties) as (keyof BrandingSettings)[];
