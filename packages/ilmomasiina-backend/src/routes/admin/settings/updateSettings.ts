import { FastifyReply, FastifyRequest } from "fastify";

import type { AdminSettings, SettingsUpdateBody } from "@tietokilta/ilmomasiina-models";
import { AuditEvent } from "@tietokilta/ilmomasiina-models";
import { getSequelize } from "../../../models";
import { changedSettings, prepareSettings, Setting } from "../../../models/setting";
import { getStoredSettings } from "../../../settings";
import { eventsAsICalCached } from "../../ical";

/** Replaces the settings. Returns the saved settings. */
export default async function updateSettings(
  request: FastifyRequest<{ Body: SettingsUpdateBody }>,
  reply: FastifyReply,
): Promise<AdminSettings> {
  // Validate and render the icons before the transaction, as rendering may take a while.
  const stored = await prepareSettings(request.body, true);

  await getSequelize().transaction(async (transaction) => {
    const previous = await Setting.getStored(transaction);
    await Setting.setStored(stored, transaction);

    // Log which fields changed. Values are not logged, as images would bloat the audit log.
    const changed = changedSettings(previous, stored);

    await request.logEvent(AuditEvent.EDIT_SETTINGS, {
      extra: { changed },
      transaction,
    });
  });
  getStoredSettings.invalidate();
  eventsAsICalCached.invalidate();
  const settings = await getStoredSettings();

  reply.status(200);
  return settings;
}
