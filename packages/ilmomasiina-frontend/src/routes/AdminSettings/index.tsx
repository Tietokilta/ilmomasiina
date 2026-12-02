import React, { useEffect } from "react";

import { Alert, Spinner } from "react-bootstrap";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { errorDesc, errorTitle } from "@tietokilta/ilmomasiina-client";
import requireAuth from "../../containers/requireAuth";
import type { TKey } from "../../i18n";
import useStore from "../../modules/store";
import paths from "../../paths";
import useBrandedDocumentTitle from "../../utils/useBrandedDocumentTitle";
import SettingsForm from "./SettingsForm";

import "./AdminSettings.scss";

const AdminSettings = () => {
  const { settings, loadError, getSettings, resetState } = useStore((state) => state.adminSettings);
  const { t } = useTranslation();

  useBrandedDocumentTitle(t("adminSettings.title"));

  useEffect(() => {
    void getSettings();
    return () => resetState();
  }, [getSettings, resetState]);

  if (loadError) {
    return (
      <>
        <h1>{t(errorTitle<TKey>(loadError, "adminSettings.loadError"))}</h1>
        <p>{t(errorDesc<TKey>(loadError, "adminSettings.loadError"))}</p>
      </>
    );
  }

  return (
    <>
      {settings?.saved !== false && <Link to={paths.adminEventsList}>&#8592; {t("adminSettings.returnToEvents")}</Link>}
      <h1>{t("adminSettings.title")}</h1>
      {settings ? (
        <>
          {settings.hasEnvVariables.length > 0 && settings.saved ? (
            <Alert variant="warning">
              {t("adminSettings.envVariables", { vars: settings.hasEnvVariables.join(", ") })}
            </Alert>
          ) : settings.hasEnvVariables.length > 0 ? (
            <Alert variant="info">
              {t("adminSettings.envVariables.notSaved", { vars: settings.hasEnvVariables.join(", ") })}
            </Alert>
          ) : !settings.saved ? (
            <Alert variant="info">{t("adminSettings.notSaved")}</Alert>
          ) : null}
          <p>{t("adminSettings.branding.info")}</p>
          <SettingsForm settings={settings} />
        </>
      ) : (
        <Spinner animation="border" />
      )}
    </>
  );
};

export default requireAuth(AdminSettings);
