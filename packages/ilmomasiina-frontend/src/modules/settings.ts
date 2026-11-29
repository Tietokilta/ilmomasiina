import { create } from "zustand";

// Import via full path to reduce entry chunk size.
import { apiFetch } from "@tietokilta/ilmomasiina-client/dist/api";
import type { FrontendBrandingSettings, FrontendSettings } from "@tietokilta/ilmomasiina-models";

/** Settings as configured by admins, with defaults resolved by the server. */
export type SettingsState = {
  /** Saved settings from the server, or `null` until loaded. */
  settings: FrontendSettings | null;
  /** Unsaved branding being previewed by an admin, or `null` if not previewing. Takes precedence over `settings`. */
  preview: FrontendBrandingSettings | null;
  /** Fetches the settings from the server. Throws on failure. */
  loadSettings: () => Promise<void>;
  /** Replaces the settings, e.g. after an admin saves changes. */
  setSettings: (settings: FrontendSettings) => void;
  /** Shows the given branding on the page without saving it. */
  previewBranding: (preview: FrontendBrandingSettings | null) => void;
};

/** Selects the branding to show: the preview if active, otherwise the saved branding. */
export const selectShownBranding = (state: SettingsState) => state.preview ?? state.settings?.branding ?? null;

/** A separate small store for settings, so that the header doesn't depend on the main (admin) store. */
export const useSettingsStore = create<SettingsState>()((set) => ({
  settings: null,
  preview: null,
  loadSettings: async () => {
    const settings = await apiFetch<FrontendSettings>("settings");
    set({ settings });
  },
  setSettings: (settings) => set({ settings }),
  previewBranding: (preview) => set({ preview }),
}));

/** Returns the saved settings. */
function useSettings(): FrontendSettings {
  const value = useSettingsStore((state) => state.settings);
  if (!value) throw new Error("Settings need to be loaded before rendering");
  return value;
}

/** Returns the branding to show on the page. */
export function useBranding(): FrontendBrandingSettings {
  const value = useSettingsStore(selectShownBranding);
  if (!value) throw new Error("Settings need to be loaded before rendering");
  return value;
}

/** Default placeholder for login email fields, used when none is configured. */
export const defaultLoginPlaceholderEmail = () => `admin@${window.location.hostname}`;

/** Returns the placeholder for login email fields. */
export function useLoginPlaceholderEmail(): string {
  return useBranding().loginPlaceholderEmail || defaultLoginPlaceholderEmail();
}

/** Returns the time zone for displaying dates. */
export function useTimezone(): string {
  return useSettings().timezone;
}

/** Returns the default language for the site. Usable outside React, as settings are loaded before rendering. */
export function getDefaultLanguage(): string {
  const { settings } = useSettingsStore.getState();
  if (!settings) throw new Error("Settings need to be loaded before rendering");
  return settings.defaultLanguage;
}

/** Returns the names of the configured frontends. */
export function useFrontendNames(): string[] {
  return useSettings().frontendNames;
}

/** Returns the currency used for payments. */
export function useCurrency(): string {
  return useSettings().currency;
}
