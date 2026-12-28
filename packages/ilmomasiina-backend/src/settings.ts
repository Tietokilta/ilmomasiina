import type { AdminSettings, BrandingSettings, FrontendSettings } from "@tietokilta/ilmomasiina-models";
import config from "./config";
import { Setting } from "./models/setting";
import createCache from "./util/cache";
import { DecodedDataUrl, decodeOptionalDataUrl } from "./util/dataUrl";
import { computeEtag } from "./util/etag";

/** Stored images served by the backend, decoded for serving. */
export interface DecodedImages {
  logo: DecodedDataUrl | null;
  faviconIco: DecodedDataUrl | null;
  faviconLight: DecodedDataUrl | null;
  /** Falls back to the light favicon. */
  faviconDark: DecodedDataUrl | null;
  appleTouchIcon: DecodedDataUrl | null;
}

/** Stored settings with values derived from them precomputed. Contains all fields; route response schemas drop the
 * ones they don't include. */
export type LoadedSettings = AdminSettings &
  FrontendSettings & {
    images: DecodedImages;
    /** ETag of the settings, for conditional requests. */
    etag: string;
  };

/** Loads all stored settings. Updates must call `invalidate()` after committing. */
export const getStoredSettings = createCache({
  maxAgeMs: 15000,
  logName: "settingsCached",
  get: async (): Promise<LoadedSettings> => {
    const stored = await Setting.getStored();
    const { ico, light, dark, appleTouch } = stored.generatedIcons;
    const faviconLight = decodeOptionalDataUrl(light);
    const settings = {
      ...stored,

      // Add env-only settings.
      currency: config.currency,
      // List the default frontend first, as it is the default choice in the editor.
      frontendNames: ["default", ...Object.keys(config.frontends).filter((name) => name !== "default")],
      oidcEnabled: config.oidcIssuer !== null,
      hasEnvVariables: Array.from(config.settingsEnvVariables.values()),
    };
    return {
      ...settings,
      // Covers all fields of both the admin and public responses.
      etag: computeEtag(JSON.stringify(settings)),

      // Decode the stored images for serving.
      images: {
        logo: decodeOptionalDataUrl(stored.branding.logo),
        faviconIco: decodeOptionalDataUrl(ico),
        faviconLight,
        faviconDark: decodeOptionalDataUrl(dark) ?? faviconLight,
        appleTouchIcon: decodeOptionalDataUrl(appleTouch),
      },
    };
  },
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
