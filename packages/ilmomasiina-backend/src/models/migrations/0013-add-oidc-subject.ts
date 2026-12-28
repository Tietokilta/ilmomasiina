import { DataTypes } from "sequelize";

import { defineMigration } from "./util";

export default defineMigration({
  name: "0013-add-oidc-subject",
  async up({ context: { sequelize, transaction } }) {
    const query = sequelize.getQueryInterface();
    await query.addColumn("user", "oidcIssuer", { type: DataTypes.STRING, allowNull: true }, { transaction });
    await query.addColumn("user", "oidcSubject", { type: DataTypes.STRING, allowNull: true }, { transaction });
    await query.addIndex("user", ["oidcIssuer", "oidcSubject"], { unique: true, transaction });
    await sequelize.query(`ALTER TABLE "user" ALTER COLUMN "password" DROP NOT NULL`, { transaction });
  },
  async down({ context: { sequelize, transaction } }) {
    // An empty hash never matches any password.
    await sequelize.query(`UPDATE "user" SET "password" = '' WHERE "password" IS NULL`, { transaction });
    await sequelize.query(`ALTER TABLE "user" ALTER COLUMN "password" SET NOT NULL`, { transaction });
    await sequelize.getQueryInterface().removeColumn("user", "oidcSubject", { transaction });
    await sequelize.getQueryInterface().removeColumn("user", "oidcIssuer", { transaction });
  },
});
