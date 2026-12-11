import React, { useEffect, useState } from "react";

import { Alert } from "react-bootstrap";
import { Trans, useTranslation } from "react-i18next";

import type { HealthResponse } from "@tietokilta/ilmomasiina-models";
import useStore from "../../modules/store";

const BLOB_URL = "https://github.com/Tietokilta/ilmomasiina/blob";
// These line ranges would be prone to change, but Ilmomasiina 2.x is nearing its end of life.
const VERSION_CHECK_URL = `${BLOB_URL}/2.x/docs/.env.example#L169-L172`;
const PRERELEASE_SETTING_URL = `${BLOB_URL}/2.x/.env.example#L177-L180`;
const MYSQL_SETTING_URL = `${BLOB_URL}/2.x/.env.example#L182-L184`;
const MIGRATION_URL = `${BLOB_URL}/2.x/docs/migration.md`;

const ExternalLink = (props: React.ComponentProps<"a">) => <Alert.Link target="_blank" rel="noreferrer" {...props} />;

const ServerHealthAlerts = () => {
  const adminApiFetch = useStore((state) => state.auth.adminApiFetch);
  const [health, setHealth] = useState<HealthResponse>();
  const { t } = useTranslation();

  useEffect(() => {
    adminApiFetch<HealthResponse>("admin/health").then(setHealth, () => {
      // These are just additional info, so failing to load them shouldn't bother the user.
    });
  }, [adminApiFetch]);

  if (!health) return null;

  const { currentVersion, updateAvailable, mysql, prerelease, updateCheckError } = health;

  return (
    <>
      {updateAvailable && (
        <Alert variant="info">
          <Trans t={t} i18nKey="health.updateAvailable">
            A new version of Ilmomasiina is available:
            <ExternalLink href={`${BLOB_URL}/v${updateAvailable}/CHANGELOG.md`}>
              {{ newVersion: updateAvailable }}
            </ExternalLink>
            . You are currently running version
            {{ currentVersion }}.
          </Trans>
        </Alert>
      )}
      {mysql && (
        <Alert variant="warning">
          <Trans t={t} i18nKey="health.mysql">
            The server is using a MySQL or MariaDB database. You will need to
            <ExternalLink href={MIGRATION_URL}>migrate to PostgreSQL</ExternalLink>
            before upgrading. You can hide this notification in the
            <ExternalLink href={MYSQL_SETTING_URL}>server settings</ExternalLink>.
          </Trans>
        </Alert>
      )}
      {prerelease && (
        <Alert variant="warning">
          <Trans t={t} i18nKey={`health.prerelease.${prerelease}`}>
            You are using a prerelease version of Ilmomasiina. You can hide this notification in the
            <ExternalLink href={PRERELEASE_SETTING_URL}>server settings</ExternalLink>.
          </Trans>
        </Alert>
      )}
      {updateCheckError && (
        <Alert variant="warning">
          <Trans t={t} i18nKey={`health.updateCheckError.${updateCheckError}`}>
            Failed to check for updates. Please check the
            <ExternalLink href={VERSION_CHECK_URL}>server configuration</ExternalLink>.
          </Trans>
        </Alert>
      )}
    </>
  );
};

export default ServerHealthAlerts;
