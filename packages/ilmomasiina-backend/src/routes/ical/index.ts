import { FastifyReply, FastifyRequest } from "fastify";
import { createEvents, DateArray, EventAttributes } from "ics";
import moment from "moment-timezone";
import { remark } from "remark";
import remarkGfm from "remark-gfm";
import { Op } from "sequelize";
import stripMarkdown from "strip-markdown";

import type { ICalQuery } from "@tietokilta/ilmomasiina-models";
import config, { eventDetailsUrl } from "../../config";
import { isKnownLanguage } from "../../i18n";
import { Event } from "../../models/event";
import { getBranding, getDefaultLanguage, getTimezone } from "../../settings";
import createCache from "../../util/cache";

function dateToArray(date: Date) {
  return [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
  ] as DateArray;
}

function localDayToArray(date: moment.Moment): DateArray {
  return [date.year(), date.month() + 1, date.date()];
}

/** Domain name for generating iCalendar UIDs.
 * @see https://datatracker.ietf.org/doc/html/rfc5545#section-3.8.4.7
 */
const uidDomain = config.icalUidDomain || new URL(config.baseUrl).hostname;

/** An event that has both a start and an end date, and can thus be exported to iCalendar. */
export type ICalExportableEvent = Event & { date: Date; endDate: Date };

/** Checks whether an event can be exported to iCalendar, i.e. has both start and end dates. */
export function isICalExportable(event: Event): event is ICalExportableEvent {
  return event.date != null && event.endDate != null;
}

export const stripMarkdownProcessor = remark()
  .use(remarkGfm)
  .use(stripMarkdown, { keep: ["link"] }) // this keeps the markdown []() syntax for links. They would be stripped otherwise.
  .freeze();

export type ICalEventOptions = {
  icalCalendarName: string;
  language: string;
  timezone: string;
};

export function icsAttrsFromEvent(
  event: ICalExportableEvent,
  { icalCalendarName, language, timezone }: ICalEventOptions,
): EventAttributes {
  const startLocal = moment(event.date).tz(timezone);
  const endLocal = moment(event.endDate).tz(timezone);
  const wholeDay =
    startLocal.isSame(startLocal.clone().startOf("day"), "minute") &&
    endLocal.isSame(endLocal.clone().endOf("day"), "minute");

  const locale = Object.hasOwn(event.languages, language) ? event.languages[language] : undefined;
  return {
    calName: icalCalendarName,
    uid: `${event.id}@${uidDomain}`,

    // Whole day events omit hours/minutes so that ics uses the VALUE=DATE format.
    // VALUE=DATE is always considered local time.
    start: wholeDay ? localDayToArray(startLocal) : dateToArray(event.date),
    startInputType: wholeDay ? "local" : "utc",
    end: wholeDay ? localDayToArray(endLocal.clone().add(1, "day")) : dateToArray(event.endDate),
    endInputType: wholeDay ? "local" : "utc",

    title: locale?.title || event.title,
    description: stripMarkdownProcessor.processSync((locale?.description || event.description) ?? "").toString(),
    location: locale?.location || event.location || undefined,
    categories: event.category ? [event.category] : undefined,
    url: eventDetailsUrl({ slug: event.slug, lang: language, frontend: event.preferredFrontend }),
  };
}

export async function eventsAsICal(language: string) {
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

  const { icalCalendarName } = await getBranding();
  const timezone = await getTimezone();

  const { error, value } = createEvents(
    events.filter(isICalExportable).map((event) => icsAttrsFromEvent(event, { icalCalendarName, language, timezone })),
  );

  if (error != null) throw new Error(`Failed to generate iCalendar: ${error}`);
  // ics types both fields as optional, but value is always set when there is no error.
  return value!;
}

export const eventsAsICalCached = createCache({
  maxAgeMs: 60 * 1000,
  logName: "eventsAsICalCached",
  get: eventsAsICal,
});

export async function sendICalFeed(
  request: FastifyRequest<{ Querystring: ICalQuery }>,
  reply: FastifyReply,
): Promise<string> {
  // Unknown languages fall back to the default rather than erroring, to keep existing subscriptions working.
  // Resolving before the cache also keeps the cache keys to known languages.
  const { lang } = request.query;
  const language = lang !== undefined && isKnownLanguage(lang) ? lang : await getDefaultLanguage();
  const cal = await eventsAsICalCached(language);

  reply.status(200);
  reply.type("text/calendar"); // Set proper content type header
  return cal;
}
