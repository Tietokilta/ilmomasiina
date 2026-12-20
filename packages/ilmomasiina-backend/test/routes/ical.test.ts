import { pick } from "lodash";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import config from "../../src/config";
import { knownLanguages } from "../../src/i18n";
import { EventLanguage } from "../../src/models/event";
import { testEvent, testEventAttributes } from "../testData";

const siteLanguage = config.defaultSettings.defaultLanguage;
const otherLanguage = knownLanguages.find((lang) => lang !== siteLanguage)!;

async function fetchICal(lang?: string) {
  const response = await server.inject({
    method: "GET",
    url: "/api/ical",
    query: lang !== undefined ? { lang } : undefined,
  });
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toMatch(/^text\/calendar/);
  // Unfold long lines (RFC 5545 section 3.1) so that values can be matched as a whole.
  return response.payload.replace(/\r\n[ \t]/g, "");
}

describe("GET /api/ical", () => {
  const originalUrl = config.frontends.default.eventDetailsUrl;
  beforeEach(() => {
    // Include the language in event URLs so that it can be verified.
    config.frontends.default.eventDetailsUrl = "http://test.invalid/{lang}/events/{slug}";
  });
  afterEach(() => {
    config.frontends.default.eventDetailsUrl = originalUrl;
  });

  /** Creates an event in `otherLanguage`, translated to the site's default language, and an untranslated event. */
  async function createEvents() {
    const translation: EventLanguage = {
      ...pick(testEventAttributes(), [
        "title",
        "description",
        "price",
        "webpageUrl",
        "facebookUrl",
        "verificationEmail",
      ]),
      // Missing translated fields fall back to the event's default language.
      location: null,
      quotas: [],
      questions: [],
    };
    const translated = await testEvent(
      {},
      { defaultLanguage: otherLanguage, languages: { [siteLanguage]: translation } },
    );
    const untranslated = await testEvent({}, { defaultLanguage: otherLanguage, languages: {} });
    return { translated, translation, untranslated };
  }

  test("uses the site's default language without lang", async () => {
    const { translated, translation, untranslated } = await createEvents();
    const cal = await fetchICal();
    expect(cal).toContain(`SUMMARY:${translation.title}\r\n`);
    expect(cal).toContain(`LOCATION:${translated.location}\r\n`);
    expect(cal).toContain(`SUMMARY:${untranslated.title}\r\n`);
    expect(cal).toContain(`URL:http://test.invalid/${siteLanguage}/events/${translated.slug}\r\n`);
    expect(cal).toContain(`URL:http://test.invalid/${siteLanguage}/events/${untranslated.slug}\r\n`);
  });

  test("renders events in the requested language", async () => {
    const { translated, untranslated } = await createEvents();
    const cal = await fetchICal(otherLanguage);
    expect(cal).toContain(`SUMMARY:${translated.title}\r\n`);
    expect(cal).toContain(`SUMMARY:${untranslated.title}\r\n`);
    expect(cal).toContain(`URL:http://test.invalid/${otherLanguage}/events/${translated.slug}\r\n`);
    expect(cal).toContain(`URL:http://test.invalid/${otherLanguage}/events/${untranslated.slug}\r\n`);
  });

  test("falls back to the site's default language for unknown languages", async () => {
    const { translated, translation } = await createEvents();
    const cal = await fetchICal("xx");
    expect(cal).toContain(`SUMMARY:${translation.title}\r\n`);
    expect(cal).toContain(`URL:http://test.invalid/${siteLanguage}/events/${translated.slug}\r\n`);
  });
});
