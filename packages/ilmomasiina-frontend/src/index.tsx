import React from "react";

import { captureException, init as initSentry } from "@sentry/browser";
import { createRoot } from "react-dom/client";

// Import via full path to reduce entry chunk size.
import { ApiError, configureApi } from "@tietokilta/ilmomasiina-client/dist/api";
import AppContainer from "./containers/AppContainer";
import SettingsLoadError from "./containers/SettingsLoadError";
import { FALLBACK_LANGUAGE, initI18n } from "./i18n";
import { getDefaultLanguage, useSettingsStore } from "./modules/settings";
import { apiUrl } from "./paths";

if (PROD && SENTRY_DSN) {
  initSentry({ dsn: SENTRY_DSN });
}

configureApi(apiUrl);

const root = createRoot(document.getElementById("root")!);

// Render only once the settings are loaded, to avoid flashing the default branding at the user.
// If they can't be loaded, the API is unusable, so show an error instead of a broken app.
useSettingsStore
  .getState()
  .loadSettings()
  .then(
    () => {
      initI18n(getDefaultLanguage());
      root.render(<AppContainer />);
    },
    (error: unknown) => {
      // eslint-disable-next-line no-console -- Sentry may be disabled, so leave a trace for debugging
      console.error("Failed to load settings", error);
      captureException(error);
      // The default language is unknown, but the user's detected language is likely to be supported anyway.
      initI18n(FALLBACK_LANGUAGE);
      root.render(<SettingsLoadError error={error as ApiError} />);
    },
  );
