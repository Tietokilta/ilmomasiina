import { afterEach, beforeEach, describe, expect, test } from "vitest";

import config from "../../src/config";
import { EventLanguage } from "../../src/models/event";
import { testEvent } from "../testData";

function localeAttrs(attrs: Partial<EventLanguage>): EventLanguage {
  return {
    title: "",
    description: null,
    price: null,
    location: null,
    webpageUrl: null,
    facebookUrl: null,
    verificationEmail: null,
    quotas: [],
    questions: [],
    ...attrs,
  };
}

async function fetchICal(lang?: string) {
  const response = await server.inject({
    method: "GET",
    url: "/api/ical",
    query: lang != null ? { lang } : undefined,
  });
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toMatch(/^text\/calendar/);
  return response.payload;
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

  async function createEvents() {
    const translated = await testEvent(
      {},
      {
        title: "Translated default",
        slug: "translated",
        description: "Default description",
        location: "Default location",
        defaultLanguage: "fi",
        languages: {
          en: localeAttrs({ title: "Translated english", description: "English description" }),
        },
      },
    );
    const untranslated = await testEvent(
      {},
      {
        title: "Untranslated default",
        slug: "untranslated",
        defaultLanguage: "fi",
        languages: {},
      },
    );
    return { translated, untranslated };
  }

  test("uses the default language without lang", async () => {
    await createEvents();
    const cal = await fetchICal();
    expect(cal).toContain("SUMMARY:Translated default");
    expect(cal).toContain("SUMMARY:Untranslated default");
    expect(cal).not.toContain("Translated english");
    expect(cal).toContain(`http://test.invalid/${config.defaultLanguage}/events/translated`);
  });

  test("renders events in the requested language", async () => {
    await createEvents();
    const cal = await fetchICal("en");
    expect(cal).toContain("SUMMARY:Translated english");
    expect(cal).toContain("DESCRIPTION:English description");
    // Missing translated fields fall back to the event's default language
    expect(cal).toContain("LOCATION:Default location");
    // Events without the language fall back to their default language
    expect(cal).toContain("SUMMARY:Untranslated default");
    expect(cal).toContain("http://test.invalid/en/events/translated");
    expect(cal).toContain("http://test.invalid/en/events/untranslated");
  });

  test("renders events in their own default language when requested", async () => {
    await createEvents();
    const cal = await fetchICal("fi");
    expect(cal).toContain("SUMMARY:Translated default");
    expect(cal).toContain("DESCRIPTION:Default description");
    expect(cal).toContain("http://test.invalid/fi/events/translated");
  });

  test("falls back to the default language for unknown languages", async () => {
    await createEvents();
    const cal = await fetchICal("xx");
    expect(cal).toContain("SUMMARY:Translated default");
    expect(cal).toContain(`http://test.invalid/${config.defaultLanguage}/events/translated`);
    expect(cal).not.toContain("/xx/");
  });
});
