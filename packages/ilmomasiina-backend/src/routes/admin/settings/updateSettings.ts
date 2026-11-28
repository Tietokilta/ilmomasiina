import { FastifyReply, FastifyRequest } from "fastify";

import type { AdminSettings, SettingsUpdateBody } from "@tietokilta/ilmomasiina-models";
import { AuditEvent, brandingKeys } from "@tietokilta/ilmomasiina-models";
import { getSequelize } from "../../../models";
import { Setting } from "../../../models/setting";
import { addEnvSettings, getStoredSettings, isKnownLanguage } from "../../../settings";
import { isValidTimezone } from "../../../util/timezone";
import { InvalidLanguage, InvalidTimezone } from "./errors";

/** Replaces the settings. Returns the saved settings. */
export default async function updateSettings(
  request: FastifyRequest<{ Body: SettingsUpdateBody }>,
  reply: FastifyReply,
): Promise<AdminSettings> {
  const { branding, timezone, defaultLanguage } = request.body;
  if (!isValidTimezone(timezone)) {
    throw new InvalidTimezone(`Unknown time zone: ${timezone}`);
  }
  if (!isKnownLanguage(defaultLanguage)) {
    throw new InvalidLanguage(`Unknown language: ${defaultLanguage}`);
  }

  const stored = await getSequelize().transaction(async (transaction) => {
    const previous = await Setting.getStored(transaction);
    await Setting.setStored({ branding, timezone, defaultLanguage }, transaction);

    // Log which fields changed. Values are not logged, as images would bloat the audit log.
    const changed: string[] = brandingKeys.filter((key) => previous.branding[key] !== branding[key]);
    if (previous.timezone !== timezone) changed.push("timezone");
    if (previous.defaultLanguage !== defaultLanguage) changed.push("defaultLanguage");

    await request.logEvent(AuditEvent.EDIT_SETTINGS, {
      extra: { changed },
      transaction,
    });

    return Setting.getStored(transaction);
  });
  getStoredSettings.invalidate();

  reply.status(200);
  return addEnvSettings(stored);
}
