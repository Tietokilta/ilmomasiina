import { mapValues } from "lodash";
import { QueryTypes, Sequelize } from "sequelize";
import { RunnableMigration, SequelizeStorage, Umzug } from "umzug";

import migrations from "../../src/models/migrations";

// Models only match the latest schema, so migration tests should use these helpers to access the database.

const getUmzug = () =>
  new Umzug({
    migrations,
    storage: new SequelizeStorage({ sequelize: db }),
    logger: undefined,
    context: db,
  });

/** Recreates the database from scratch with the schema that a migration runs on. Call this before each test. */
export async function resetDatabaseBefore(migration: RunnableMigration<Sequelize>) {
  await db.getQueryInterface().dropAllTables();
  await db.getQueryInterface().dropAllEnums();
  const previous = migrations.slice(0, migrations.indexOf(migration));
  await getUmzug().up({ migrations: previous.map(({ name }) => name) });
}

/** Runs a migration. */
export async function runMigration(migration: RunnableMigration<Sequelize>) {
  await getUmzug().up({ migrations: [migration.name] });
}

/** Inserts rows into a table. Adds timestamps, and converts arrays and plain objects to JSON. */
export async function insert(table: string, rows: Record<string, unknown>[]) {
  const now = new Date();
  await db.getQueryInterface().bulkInsert(
    table,
    rows.map((row) => ({
      createdAt: now,
      updatedAt: now,
      ...mapValues(row, (value) =>
        typeof value === "object" && value !== null && !(value instanceof Date) ? JSON.stringify(value) : value,
      ),
    })),
  );
}

/** Runs a SELECT query. */
export function select<T extends object>(sql: string) {
  return db.query<T>(sql, { type: QueryTypes.SELECT });
}
