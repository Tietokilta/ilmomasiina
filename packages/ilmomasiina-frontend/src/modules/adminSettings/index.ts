import { ApiError } from "@tietokilta/ilmomasiina-client";
import type { AdminSettings, SettingsUpdateBody } from "@tietokilta/ilmomasiina-models";
import storeSlice from "../../utils/storeSlice";
import type { Root } from "../store";

export interface AdminSettingsState {
  /** Stored settings, for editing. */
  settings: AdminSettings | null;
  loadError?: ApiError;
}

const initialState: AdminSettingsState = {
  settings: null,
};

export type AdminSettingsSlice = AdminSettingsState & {
  resetState: () => void;
  getSettings: () => Promise<void>;
  /** Saves the settings and returns the saved settings.
   * The caller is responsible for applying them to the settings store.
   */
  updateSettings: (data: SettingsUpdateBody) => Promise<AdminSettings>;
};

export const adminSettingsSlice = storeSlice<Root>()(
  "adminSettings",
  (set, get, store, getSlice, setSlice, resetState) => ({
    ...initialState,
    resetState,

    getSettings: async () => {
      try {
        const response = await get().auth.adminApiFetch<AdminSettings>("admin/settings");
        setSlice({ settings: response, loadError: undefined });
      } catch (e) {
        setSlice({ settings: null, loadError: e as ApiError });
      }
    },

    updateSettings: async (data: SettingsUpdateBody) => {
      const settings = await get().auth.adminApiFetch<AdminSettings>("admin/settings", {
        method: "PUT",
        body: data,
      });
      setSlice({ settings });
      return settings;
    },
  }),
);
