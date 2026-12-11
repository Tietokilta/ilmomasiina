import { FastifyReply, FastifyRequest } from "fastify";

import type { HealthResponse } from "@tietokilta/ilmomasiina-models";
import config from "../../../config";
import { currentVersion, getUpdateAvailable, getUpdateCheckError, prereleaseType } from "../../../cron/checkForUpdates";
import { getSequelize } from "../../../models";

export default async function getServerHealth(
  request: FastifyRequest,
  response: FastifyReply,
): Promise<HealthResponse> {
  response.status(200);
  return {
    currentVersion,
    prerelease: !config.ignorePrereleaseBuild ? prereleaseType : null,
    updateAvailable: getUpdateAvailable(),
    updateCheckError: getUpdateCheckError(),
    // Covers MariaDB and CLEARDB_DATABASE_URL, too.
    mysql: !config.ignoreMysqlDeprecation && getSequelize().getDialect() !== "postgres",
  };
}
