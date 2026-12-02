import { FastifyReply, FastifyRequest } from "fastify";
import { createEvents, DateArray } from "ics";
import { Op } from "sequelize";

import type { ICalQuery } from "@tietokilta/ilmomasiina-models";
import config, { eventDetailsUrl } from "../../config";
import { KnownLanguage, knownLanguages } from "../../i18n";
import { Event } from "../../models/event";

function dateToArray(date: Date) {
  return [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
  ] as DateArray;
}

/** Domain name for generating iCalendar UIDs.
 * @see https://datatracker.ietf.org/doc/html/rfc5545#section-3.8.4.7
 */
const uidDomain = config.icalUidDomain || new URL(config.baseUrl).hostname;

/** Returns the language version of the event's localizable fields, falling back to the default language. */
function getLocalizedFields(event: Event, lang: string) {
  const locale = event.languages[lang] ?? event;
  return {
    title: locale.title || event.title,
    description: locale.description || event.description,
    location: locale.location || event.location,
  };
}

export async function eventsAsICal(lang: KnownLanguage = config.defaultLanguage) {
  const events = await Event.scope("user").findAll({
    where: [
      {
        listed: true,
        // only events, not signup-only
        date: { [Op.ne]: null },
        // ignore legacy events with no end date
        endDate: { [Op.ne]: null },
      },
    ],
    order: [
      ["date", "ASC"],
      ["registrationEndDate", "ASC"],
      ["title", "ASC"],
    ],
  });

  const { error, value } = createEvents(
    events.map((event) => {
      const { title, description, location } = getLocalizedFields(event, lang);
      return {
        calName: config.icalCalendarName,
        uid: `${event.id}@${uidDomain}`,
        start: dateToArray(event.date!),
        startInputType: "utc",
        end: dateToArray(new Date(event.endDate!)),
        endInputType: "utc",
        title,
        description: description || undefined, // TODO convert markdown
        location: location || undefined,
        categories: event.category ? [event.category] : undefined,
        url: eventDetailsUrl({ slug: event.slug, lang, frontend: event.preferredFrontend }),
      };
    }),
  );

  if (error != null) throw new Error(`Failed to generate iCalendar: ${error}`);
  return value;
}

function isKnownLanguage(lang: string | undefined): lang is KnownLanguage {
  return lang != null && (knownLanguages as string[]).includes(lang);
}

export async function sendICalFeed(
  request: FastifyRequest<{ Querystring: ICalQuery }>,
  reply: FastifyReply,
): Promise<void> {
  // Unknown languages fall back to the default rather than erroring, to keep existing subscriptions working.
  const { lang } = request.query;
  const cal = await eventsAsICal(isKnownLanguage(lang) ? lang : config.defaultLanguage);

  reply.status(200);
  reply.type("text/calendar"); // Set proper content type header
  reply.send(cal);
}
