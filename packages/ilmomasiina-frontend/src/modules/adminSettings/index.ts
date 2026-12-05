import { ApiError } from "@tietokilta/ilmomasiina-client";
import type { AdminSettings, SettingsUpdateBody } from "@tietokilta/ilmomasiina-models";
import storeSlice from "../../utils/storeSlice";
import type { Root } from "../store";

export interface AdminSettingsState {
  /** Stored settings, for editing. */
  settings: AdminSettings | null;
  loadError?: ApiError;
  /** Whether the settings are known to have been saved once. Kept on reset, as this can't change back. */
  saved: boolean;
}

const initialState: AdminSettingsState = {
  settings: null,
  saved: false,
};

export type AdminSettingsSlice = AdminSettingsState & {
  resetState: () => void;
  getSettings: () => Promise<void>;
  /** Saves the settings and returns the saved settings.
   * The caller is responsible for reloading the public settings store.
   */
  updateSettings: (data: SettingsUpdateBody) => Promise<AdminSettings>;
};

export const adminSettingsSlice = storeSlice<Root>()("adminSettings", (set, get, store, getSlice, setSlice) => ({
  ...initialState,
  resetState: () => setSlice({ settings: null, loadError: undefined }),

  getSettings: async () => {
    try {
      const response = await get().auth.adminApiFetch<AdminSettings>("admin/settings");
      setSlice({ settings: response, loadError: undefined, saved: response.saved });
    } catch (e) {
      setSlice({ settings: null, loadError: e as ApiError });
    }
  },

  updateSettings: async (data: SettingsUpdateBody) => {
    const settings = await get().auth.adminApiFetch<AdminSettings>("admin/settings", {
      method: "PUT",
      body: data,
    });
    setSlice({ settings, saved: settings.saved });
    return settings;
  },
}));
