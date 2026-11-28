import { FastifyReply, FastifyRequest } from "fastify";

import type { AdminSettings } from "@tietokilta/ilmomasiina-models";
import { addEnvSettings, getStoredSettings } from "../../settings";

/** Returns the current settings. Public, as the frontend needs them before login.
 * The response schema drops fields not visible to non-admins.
 */
export async function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<AdminSettings> {
  const settings = addEnvSettings(await getStoredSettings());

  reply.status(200);
  return settings;
}
