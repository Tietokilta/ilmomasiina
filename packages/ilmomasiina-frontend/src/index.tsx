import React from "react";

import { init as initSentry } from "@sentry/browser";
import { createRoot } from "react-dom/client";

// Import via full path to reduce entry chunk size.
import { configureApi } from "@tietokilta/ilmomasiina-client/dist/api";
import AppContainer from "./containers/AppContainer";
import { FALLBACK_LANGUAGE, initI18n } from "./i18n";
import { useSettingsStore } from "./modules/settings";
import { apiUrl } from "./paths";

if (PROD && SENTRY_DSN) {
  initSentry({ dsn: SENTRY_DSN });
}

configureApi(apiUrl);

/** How long to wait for the settings before rendering anyway, to not block the app on a slow or failing API. */
const SETTINGS_LOAD_TIMEOUT = 3000;

// Start loading the settings immediately and render only once they're available, to avoid flashing the default
// branding at the user. Failures are ignored by loadSettings, so this only waits for the timeout in that case.
const settingsLoaded = useSettingsStore.getState().loadSettings();
const timeout = new Promise<void>((resolve) => {
  setTimeout(resolve, SETTINGS_LOAD_TIMEOUT);
});

void Promise.race([settingsLoaded, timeout]).then(() => {
  initI18n(useSettingsStore.getState().settings?.defaultLanguage ?? FALLBACK_LANGUAGE);
  const root = createRoot(document.getElementById("root")!);
  root.render(<AppContainer />);
});
