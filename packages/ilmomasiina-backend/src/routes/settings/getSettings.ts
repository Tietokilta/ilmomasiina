import { FastifyReply, FastifyRequest } from "fastify";

import type { AdminSettings, FrontendSettings } from "@tietokilta/ilmomasiina-models";
import { getStoredSettings } from "../../settings";

/** Returns the current settings. Public, as the frontend needs them before login.
 * The response schema drops fields not visible to non-admins.
 */
export async function getSettings(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AdminSettings & FrontendSettings> {
  const settings = await getStoredSettings();

  reply.status(200);
  return settings;
}
