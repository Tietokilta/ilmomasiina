import { defineMigration } from "./util";

export default defineMigration({
  name: "0013-fix-ambiguous-events",
  async up({ context: { sequelize, transaction } }) {
    await sequelize.query(
      `
        -- Collect changed events for the audit log.
        CREATE TEMPORARY TABLE "changed_event" ("id" char(12)) ON COMMIT DROP;

        -- Guess an end date for events that only have a start date.
        WITH "changed" AS (
          UPDATE "event" SET "endDate" = "date" + interval '4 hours'
          WHERE "date" IS NOT NULL AND "endDate" IS NULL
          RETURNING "id"
        )
        INSERT INTO "changed_event" SELECT "id" FROM "changed";

        -- Unpack and normalize question options from all languages into rows.
        -- "language" is empty for the default language.
        CREATE TEMPORARY TABLE "option" ON COMMIT DROP AS
        -- Collect options from the default language first.
        WITH "default" AS (
          SELECT "id" AS "questionId", "eventId", "order", "index", "text"
          FROM "question"
          CROSS JOIN json_array_elements_text(
            CASE
              WHEN json_typeof("options") = 'array' THEN "options"
              -- Treat missing options as one empty option if the question needs them.
              WHEN "type" IN ('select', 'checkbox') THEN '[""]'
            END
          ) WITH ORDINALITY AS "element"("text", "index")
          WHERE "deletedAt" IS NULL
        )
        -- Map the default language options to rows.
        SELECT "questionId", '' AS "language", "index", "text"
        FROM "default"
        -- Add options from other languages.
        UNION ALL
        -- Previous versions allowed missing options in other languages, or a different number of them, via the API.
        -- Drop excess options (FROM "default") and fill with empty strings (coalesce) to match the default language.
        SELECT
          "questionId", "language", "index",
          coalesce("value" -> 'questions' -> "order" -> 'options' ->> ("index" - 1)::int, '')
        FROM "default"
        JOIN "event" ON "event"."id" = "default"."eventId"
        CROSS JOIN json_each("languages") AS "translation"("language", "value");

        -- For empty options in the default language, fill with a translation when available, or a placeholder otherwise.
        UPDATE "option" SET "text" = coalesce(
          (
            SELECT min("other"."text")
            FROM "option" AS "other"
            WHERE "other"."questionId" = "option"."questionId"
              AND "other"."index" = "option"."index"
              AND "other"."text" <> ''
          ),
          '-'
        )
        WHERE "language" = '' AND "text" = '';

        -- Add suffixes to duplicate options within a language, within the maximum length of 255.
        -- The new texts must not cause more duplicates, so they have to be picked one by one.
        DO $$
        DECLARE
          "duplicate" record;
        BEGIN
          FOR "duplicate" IN
            SELECT * FROM (
              SELECT *, row_number() OVER (PARTITION BY "questionId", "language", "text" ORDER BY "index") AS "nth"
              FROM "option"
              WHERE "text" <> ''
            ) AS "numbered"
            WHERE "nth" > 1
            ORDER BY "nth"
          LOOP
            UPDATE "option" SET "text" = (
              SELECT "candidate"
              FROM generate_series(2, 1000) AS "number"
              CROSS JOIN concat(' (', "number", ')') AS "suffix"
              CROSS JOIN concat(left("duplicate"."text", 255 - length("suffix")), "suffix") AS "candidate"
              WHERE NOT EXISTS (
                SELECT FROM "option" AS "other"
                WHERE "other"."questionId" = "duplicate"."questionId"
                  AND "other"."language" = "duplicate"."language"
                  AND "other"."text" = "candidate"
              )
              ORDER BY "number"
              LIMIT 1
            )
            WHERE "questionId" = "duplicate"."questionId"
              AND "language" = "duplicate"."language"
              AND "index" = "duplicate"."index";
          END LOOP;
        END $$;

        -- Clear non-default translations that match a different option in another language.
        UPDATE "option" SET "text" = ''
        FROM "option" AS "other"
        WHERE "option"."language" <> ''
          AND "other"."questionId" = "option"."questionId"
          AND "other"."index" <> "option"."index"
          AND "other"."text" = "option"."text"
          -- If the translation matches the default language, it can be safely kept.
          AND NOT EXISTS (
            SELECT FROM "option" AS "default"
            WHERE "default"."language" = ''
              AND "default"."questionId" = "option"."questionId"
              AND "default"."index" = "option"."index"
              AND "default"."text" = "option"."text"
          );

        -- Save changed options. An event can have many in "languages", so they have to be updated one by one.
        DO $$
        DECLARE
          "fixed" record;
        BEGIN
          FOR "fixed" IN
            SELECT
              "question"."id" AS "questionId",
              "eventId",
              "language",
              ARRAY["language", 'questions', "order"::text, 'options'] AS "path",
              jsonb_agg("text" ORDER BY "index") AS "options"
            FROM "option"
            JOIN "question" ON "question"."id" = "option"."questionId"
            GROUP BY "question"."id", "language"
          LOOP
            IF "fixed"."language" = '' THEN
              UPDATE "question" SET "options" = "fixed"."options"
              WHERE "id" = "fixed"."questionId"
                AND "options"::jsonb IS DISTINCT FROM "fixed"."options";
            ELSE
              UPDATE "event" SET "languages" = jsonb_set("languages"::jsonb, "fixed"."path", "fixed"."options")
              WHERE "id" = "fixed"."eventId"
                AND "languages"::jsonb #> "fixed"."path" <> "fixed"."options";
            END IF;

            IF FOUND THEN
              INSERT INTO "changed_event" VALUES ("fixed"."eventId");
            END IF;
          END LOOP;
        END $$;

        INSERT INTO "auditlog" ("ipAddress", "action", "eventId", "eventName", "createdAt", "updatedAt")
        SELECT 'internal', 'event.migrate', "id", "title", now(), now()
        FROM "event"
        WHERE "id" IN (SELECT "id" FROM "changed_event") AND "deletedAt" IS NULL;
      `,
      { transaction },
    );
  },
});
