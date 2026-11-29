import { defineMigration } from "./util";

export default defineMigration({
  name: "0011-null-empty-question-options",
  async up({ context: { sequelize, transaction } }) {
    // Versions before 3.0 saved options as [] for some questions. The API only allows null or a non-empty list.
    await sequelize.query(`UPDATE "question" SET "options" = NULL WHERE "options"::text = '[]'`, { transaction });
  },
});
