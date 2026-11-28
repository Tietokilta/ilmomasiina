import { DataTypes } from "sequelize";

import config from "../../config";
import { defineMigration } from "./util";

/** Languages known when this migration was written, in order of preference. */
const knownLanguages = ["fi", "en"];

export default defineMigration({
  name: "0012-add-settings",
  async up({ context: { sequelize, transaction } }) {
    const query = sequelize.getQueryInterface();
    await query.createTable(
      "setting",
      {
        key: {
          type: DataTypes.STRING(64),
          allowNull: false,
          primaryKey: true,
        },
        value: {
          type: DataTypes.JSONB,
          allowNull: false,
        },
      },
      { transaction },
    );

    // Events not saved since 0007 have a NULL defaultLanguage, previously resolved to DEFAULT_LANGUAGE at runtime.
    // Store that value, so that the default language can be changed in settings without affecting old events.
    // Validation has always prevented the default language from appearing in languages, so if it does,
    // DEFAULT_LANGUAGE has changed since the event was saved. Pick the first other language not in languages then.
    await sequelize.query(
      `UPDATE "event" SET "defaultLanguage" = COALESCE(
        (
          SELECT candidate FROM unnest($1::text[]) WITH ORDINALITY AS t(candidate, priority)
          WHERE NOT "languages"::jsonb ? candidate
          ORDER BY priority LIMIT 1
        ),
        $2
      )
      WHERE "defaultLanguage" IS NULL`,
      {
        bind: [[config.defaultSettings.defaultLanguage, ...knownLanguages], config.defaultSettings.defaultLanguage],
        transaction,
      },
    );
    await sequelize.query(`ALTER TABLE "event" ALTER COLUMN "defaultLanguage" SET NOT NULL`, { transaction });
  },
  async down({ context: { sequelize, transaction } }) {
    // Filled-in default languages are valid in older versions, so they are left as is.
    await sequelize.query(`ALTER TABLE "event" ALTER COLUMN "defaultLanguage" DROP NOT NULL`, { transaction });
    await sequelize.getQueryInterface().dropTable("setting", { transaction });
  },
});
