import { FastifyReply, FastifyRequest } from "fastify";

import type { HealthResponse } from "@tietokilta/ilmomasiina-models";
import config from "../../../config";
import { getUpdateAvailable, getUpdateCheckError, prereleaseType } from "../../../cron/checkForUpdates";

export default async function getServerHealth(
  request: FastifyRequest,
  response: FastifyReply,
): Promise<HealthResponse> {
  response.status(200);
  return {
    prerelease: !config.ignorePrereleaseBuild ? prereleaseType : null,
    updateAvailable: getUpdateAvailable(),
    updateCheckError: getUpdateCheckError(),
    mysql: !config.ignoreMysqlDeprecation && config.dbDialect === "mysql",
  };
}
