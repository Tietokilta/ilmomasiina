import { mapValues } from "lodash";
import { beforeEach, describe, expect, test } from "vitest";

import { AuditEvent } from "@tietokilta/ilmomasiina-models";
import migration from "../../src/models/migrations/0013-fix-ambiguous-events";
import { insert, resetDatabaseBefore, runMigration, select } from "./utils";

beforeEach(() => resetDatabaseBefore(migration));

type TestEvent = {
  id: string;
  date?: Date | null;
  endDate?: Date | null;
  languages?: object;
  deletedAt?: Date;
};

const insertEvent = (event: TestEvent) =>
  insert("event", [{ title: "Event", slug: event.id, defaultLanguage: "fi", languages: {}, ...event }]);

async function migrateEvent(attrs: { date: Date | null; endDate: Date | null }) {
  await insertEvent({ id: "event", ...attrs });
  await runMigration(migration);
  const [event] = await select(`SELECT "date", "endDate" FROM "event"`);
  return event;
}

type Options = string[] | null;

type TestQuestion = {
  type?: "text" | "select" | "checkbox";
  options: Options;
  prices?: number[];
  /** Options in other languages. */
  translations?: Record<string, Options>;
  deletedAt?: Date;
};

/** Runs the migration on an event with the given questions, and returns the questions (except deleted ones) after it. */
async function migrateQuestions(questions: TestQuestion[]) {
  const existing = questions.filter((question) => !question.deletedAt);
  await insertEvent({
    id: "event",
    languages: mapValues(existing[0].translations, (_, language) => ({
      title: `Event in ${language}`,
      quotas: [],
      questions: existing.map(({ translations }, i) => ({
        question: `Question ${i} in ${language}`,
        options: translations![language],
      })),
    })),
  });
  await insert(
    "question",
    questions.map(({ type = "checkbox", options, prices, deletedAt }, i) => ({
      id: `question${i}`,
      eventId: "event",
      question: "Question",
      type,
      // Deleted questions keep the order they had
      order: deletedAt ? 0 : existing.indexOf(questions[i]),
      options,
      prices,
      deletedAt,
    })),
  );

  await runMigration(migration);

  const [{ languages }] = await select<{
    languages: Record<string, { title: string; questions: { question: string; options: Options }[] }>;
  }>(`SELECT "languages" FROM "event"`);
  const migrated = await select<{ options: Options; prices: number[] | null }>(
    `SELECT "options", "prices" FROM "question" WHERE "deletedAt" IS NULL ORDER BY "order"`,
  );

  // Nothing else in languages should change
  for (const [language, { title, questions: translated }] of Object.entries(languages)) {
    expect(title).toBe(`Event in ${language}`);
    expect(translated.map(({ question }) => question)).toEqual(existing.map((_, i) => `Question ${i} in ${language}`));
  }

  return migrated.map((question, i) => ({
    ...question,
    translations: mapValues(languages, (language) => language.questions[i].options),
  }));
}

/** Runs the migration on an event with the given question, and returns the question after it. */
async function migrateQuestion(question: TestQuestion) {
  const [migrated] = await migrateQuestions([question]);
  return migrated;
}

describe("event end dates", () => {
  const date = new Date("2026-01-01T12:00:00Z");

  test("are added if missing", async () => {
    expect(await migrateEvent({ date, endDate: null })).toEqual({ date, endDate: new Date("2026-01-01T16:00:00Z") });
  });

  test("are kept if present", async () => {
    const endDate = new Date("2026-01-01T13:00:00Z");
    expect(await migrateEvent({ date, endDate })).toEqual({ date, endDate });
  });

  test("are not added to signup-only events", async () => {
    expect(await migrateEvent({ date: null, endDate: null })).toEqual({ date: null, endDate: null });
  });
});

describe("valid options", () => {
  test("are kept", async () => {
    const question = {
      options: ["A", "B", "C"],
      prices: [100, 200, 300],
      translations: { en: ["A", "X", ""], sv: ["", "X", "Y"] },
    };
    expect(await migrateQuestion(question)).toEqual(question);
  });

  test("are kept as null if not needed", async () => {
    const question = { options: null, translations: { en: null } };
    expect(await migrateQuestion({ type: "text", ...question })).toEqual({ ...question, prices: null });
  });
});

describe("empty options", () => {
  test("are replaced by placeholders if empty in all languages", async () => {
    expect(
      await migrateQuestion({
        options: ["", "A", "", "B"],
        prices: [100, 200, 300, 400],
        translations: { en: ["", "X", "", ""] },
      }),
    ).toEqual({
      options: ["-", "A", "- (2)", "B"],
      prices: [100, 200, 300, 400],
      translations: { en: ["", "X", "", ""] },
    });
  });

  test.each(["select", "checkbox"] as const)(
    "are replaced by a placeholder if a %s question has no options",
    async (type) => {
      expect(await migrateQuestion({ type, options: null, translations: { en: [], sv: null } })).toEqual({
        options: ["-"],
        prices: null,
        translations: { en: [""], sv: [""] },
      });
    },
  );

  test("are replaced by a translation if there is one", async () => {
    expect(
      await migrateQuestion({
        options: ["", "B"],
        prices: [100, 200],
        translations: { en: ["", "Y"], sv: ["X", ""] },
      }),
    ).toEqual({
      options: ["X", "B"],
      prices: [100, 200],
      translations: { en: ["", "Y"], sv: ["X", ""] },
    });
  });
});

describe("duplicate options in a language", () => {
  test("are numbered", async () => {
    expect(
      await migrateQuestion({
        options: ["A", "B", "A", "A"],
        prices: [100, 200, 300, 400],
        translations: { en: ["X", "Y", "Y", "Z"] },
      }),
    ).toEqual({
      options: ["A", "B", "A (2)", "A (3)"],
      prices: [100, 200, 300, 400],
      translations: { en: ["X", "Y", "Y (2)", "Z"] },
    });
  });

  test("are not numbered to match another option", async () => {
    const { options } = await migrateQuestion({ options: ["A", "A", "A (2)", "A (2)"] });
    expect(options).toEqual(["A", "A (3)", "A (2)", "A (2) (2)"]);
  });

  test("do not exceed the maximum length", async () => {
    const start = "A".repeat(251);
    const { options } = await migrateQuestion({
      options: [`${start}1234`, `${start}1234`, `${start}5678`, `${start}5678`],
    });
    expect(options).toEqual([
      `${start}1234`,
      expect.stringMatching(/^A{251} \([23]\)$/),
      `${start}5678`,
      expect.stringMatching(/^A{251} \([23]\)$/),
    ]);
    expect(new Set(options).size).toBe(4);
  });
});

describe("translations", () => {
  test("are cleared if they match a different option in the default language", async () => {
    const { options, translations } = await migrateQuestion({
      options: ["A", "B", "C"],
      translations: { en: ["A", "C", "B"], sv: ["X", "Y", "A"] },
    });
    expect(options).toEqual(["A", "B", "C"]);
    expect(translations).toEqual({ en: ["A", "", ""], sv: ["X", "Y", ""] });
  });

  test("are cleared if they match a different option in another language", async () => {
    const { options, translations } = await migrateQuestion({
      options: ["A", "B", "C"],
      translations: { en: ["X", "Y", "Z"], sv: ["Y", "X", "Z"] },
    });
    expect(options).toEqual(["A", "B", "C"]);
    expect(translations).toEqual({ en: ["", "", "Z"], sv: ["", "", "Z"] });
  });

  test("are added if missing", async () => {
    const { options, translations } = await migrateQuestion({
      options: ["A", "B"],
      translations: { en: null, sv: ["X", "Y"] },
    });
    expect(options).toEqual(["A", "B"]);
    expect(translations).toEqual({ en: ["", ""], sv: ["X", "Y"] });
  });

  test("are adjusted to the number of options in the default language", async () => {
    const { options, translations } = await migrateQuestion({
      options: ["A", "B"],
      translations: { en: ["X"], sv: ["X", "Y", "Z"], de: [] },
    });
    expect(options).toEqual(["A", "B"]);
    expect(translations).toEqual({ en: ["X", ""], sv: ["X", "Y"], de: ["", ""] });
  });

  test("are matched to the correct question", async () => {
    expect(
      await migrateQuestions([
        { options: ["", "X", "X"], deletedAt: new Date() },
        { options: ["A", "B"], translations: { en: ["X", "Y"] } },
        { type: "text", options: null, translations: { en: null } },
        { options: ["", "A"], translations: { en: ["", "X"] } },
        { options: ["A", "B"], translations: { en: ["B", "Y"] } },
      ]),
    ).toEqual([
      { options: ["A", "B"], prices: null, translations: { en: ["X", "Y"] } },
      { options: null, prices: null, translations: { en: null } },
      { options: ["-", "A"], prices: null, translations: { en: ["", "X"] } },
      { options: ["A", "B"], prices: null, translations: { en: ["", "Y"] } },
    ]);
  });
});

describe("audit log", () => {
  const date = new Date("2026-01-01T12:00:00Z");

  const getLogs = () => select(`SELECT "action", "eventId", "eventName", "user" FROM "auditlog" ORDER BY "eventId"`);

  const eventLog = (eventId: string) => ({ action: AuditEvent.MIGRATE_EVENT, eventId, eventName: "Event", user: null });

  test("contains changed events", async () => {
    await insertEvent({ id: "changed", date, endDate: null });
    await insertEvent({ id: "unchanged", date, endDate: date });
    await insertEvent({ id: "deleted", date, endDate: null, deletedAt: new Date() });
    await runMigration(migration);
    expect(await getLogs()).toEqual([eventLog("changed")]);
  });

  test("contains each event once", async () => {
    await migrateQuestions([
      { options: ["A", "A"], translations: { en: ["X", "X"], sv: ["", "A"] } },
      { options: ["A", "A"], translations: { en: ["X", "X"], sv: ["", "A"] } },
    ]);
    expect(await getLogs()).toEqual([eventLog("event")]);
  });

  test("contains events with only translations changed", async () => {
    await migrateQuestion({ options: ["A", "B"], translations: { en: ["X", "X"] } });
    expect(await getLogs()).toEqual([eventLog("event")]);
  });

  test("does not contain events with valid options", async () => {
    await migrateQuestion({ options: ["A", "B"], translations: { en: ["X", ""] } });
    expect(await getLogs()).toEqual([]);
  });
});
