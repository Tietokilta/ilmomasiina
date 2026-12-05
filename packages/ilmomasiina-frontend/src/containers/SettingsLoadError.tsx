import React from "react";

import { Container } from "react-bootstrap";
import { useTranslation } from "react-i18next";

// Import via full path to reduce entry chunk size.
import type { ApiError } from "@tietokilta/ilmomasiina-client/dist/api";
import { errorDesc, errorTitle } from "@tietokilta/ilmomasiina-client/dist/utils/errorMessage";
import type { TKey } from "../i18n";

import "../styles/app.scss";

type Props = {
  error: ApiError;
};

/** Shown instead of the app if the settings can't be loaded. Branding is unavailable, so the header and footer are not
 * shown. */
const SettingsLoadError = ({ error }: Props) => {
  const { t } = useTranslation();

  return (
    <div className="layout-wrapper">
      <Container>
        <div className="ilmo--status-container">
          <h1>{t(errorTitle<TKey>(error))}</h1>
          <p>{t(errorDesc<TKey>(error))}</p>
        </div>
      </Container>
    </div>
  );
};

export default SettingsLoadError;
