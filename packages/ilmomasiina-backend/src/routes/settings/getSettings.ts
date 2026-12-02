import { FastifyReply, FastifyRequest } from "fastify";

import type { AdminSettings, FrontendSettings } from "@tietokilta/ilmomasiina-models";
import { getStoredSettings } from "../../settings";
import { matchesEtag } from "../../util/etag";

/** Returns the current settings. Public, as the frontend needs them before login.
 * The response schema drops fields not visible to non-admins.
 */
export async function getSettings(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AdminSettings & FrontendSettings> {
  const settings = await getStoredSettings();

  // Settings change rarely, but must apply immediately, so let browsers revalidate their cached copy.
  reply.header("Cache-Control", "no-cache");
  reply.header("ETag", settings.etag);
  if (matchesEtag(request.headers["if-none-match"], settings.etag)) {
    reply.status(304);
    return reply.send();
  }
  reply.status(200);
  return settings;
}
