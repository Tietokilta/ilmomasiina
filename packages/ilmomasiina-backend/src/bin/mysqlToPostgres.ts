// Copies the database of an Ilmomasiina 2.2.x installation from MySQL/MariaDB to PostgreSQL.
// See docs/migration.md for instructions.

// Tables and rows must be copied in order, on a single transaction.
/* eslint-disable no-await-in-loop */

import { ConnectionError, QueryTypes, Sequelize, Transaction } from "sequelize";
import { SequelizeStorage, Umzug } from "umzug";

// Also loads .env, if present.
import sequelizeConfig from "../models/config";
import migrations from "../models/migrations";

const sourceConfig = sequelizeConfig.default;

// Later migrations also convert data, so they must only run after the data has been copied.
const REQUIRED_MIGRATIONS = [
  "0000-initial",
  "0001-add-audit-logs",
  "0002-add-event-endDate",
  "0003-add-signup-language",
  "0004-answers-to-json",
  "0005-add-indexes",
  "0006-json-datatype",
  "0007-add-languages",
];

// In foreign key order.
const TABLES = ["event", "quota", "question", "signup", "answer", "user", "auditlog"];
const TABLES_WITH_SEQUENCES = ["answer", "user", "auditlog"];
const JSON_COLUMNS: Record<string, string[]> = { event: ["languages"], question: ["options"], answer: ["answer"] };

const CHUNK_SIZE = 1000;

/** Thrown for problems that the user should be able to solve. */
class MigrationError extends Error {}

type Row = Record<string, unknown>;

function connectTarget() {
  const { PG_HOST, PG_PORT, PG_SSL, PG_USER, PG_PASSWORD, PG_DATABASE } = process.env;
  if (!PG_HOST || !PG_USER || !PG_DATABASE) {
    throw new MigrationError(
      "PG_HOST, PG_USER and PG_DATABASE must be set to the new PostgreSQL database. Also set PG_PORT, PG_PASSWORD and PG_SSL if necessary.",
    );
  }
  return new Sequelize({
    dialect: "postgres",
    host: PG_HOST,
    port: PG_PORT ? Number(PG_PORT) : undefined,
    username: PG_USER,
    password: PG_PASSWORD,
    database: PG_DATABASE,
    dialectOptions: PG_SSL === "true" || PG_SSL === "1" ? { ssl: true } : {},
    logging: false,
  });
}

async function checkConnection(db: Sequelize, description: string) {
  try {
    await db.authenticate();
  } catch (err) {
    const { host, port } = db.config;
    // The message is empty if localhost resolves to multiple addresses and all of them fail.
    const { message, parent } = err as ConnectionError;
    const reason = message || (parent as NodeJS.ErrnoException).code;
    throw new MigrationError(`Could not connect to the ${description} database at ${host}:${port}: ${reason}`);
  }
}

const quote = (db: Sequelize, name: string) => db.getQueryInterface().quoteIdentifier(name);

const select = <T extends Row = Row>(db: Sequelize, sql: string, transaction?: Transaction) =>
  db.query<T>(sql, { type: QueryTypes.SELECT, transaction });

async function countRows(db: Sequelize, table: string, transaction?: Transaction) {
  const [row] = await select(db, `SELECT COUNT(*) AS num FROM ${quote(db, table)}`, transaction);
  return Number(row.num);
}

async function getMigrations(db: Sequelize) {
  if (!(await db.getQueryInterface().tableExists("SequelizeMeta"))) return [];
  const rows = await select<{ name: string }>(db, `SELECT name FROM ${quote(db, "SequelizeMeta")}`);
  return rows.map((row) => row.name);
}

/** Checks that the database is exactly on the last migration of Ilmomasiina 2.x. */
async function checkMigrations(db: Sequelize, description: string, hint: string) {
  const executed = await getMigrations(db);
  const missing = REQUIRED_MIGRATIONS.filter((name) => !executed.includes(name));
  const unexpected = executed.filter((name) => !REQUIRED_MIGRATIONS.includes(name));
  if (missing.length || unexpected.length) {
    throw new MigrationError(
      [
        `The ${description} database is not exactly on migration ${REQUIRED_MIGRATIONS.at(-1)}.`,
        missing.length && `Missing migrations: ${missing.join(", ")}`,
        unexpected.length && `Unexpected migrations: ${unexpected.join(", ")}`,
        hint,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
}

async function prepareTarget(target: Sequelize) {
  // Don't touch a database that has been used for something else, including Ilmomasiina 3.x.
  const hint = "Use an empty PostgreSQL database, and don't start Ilmomasiina on it before running this script.";
  if (!(await target.getQueryInterface().showAllTables()).length) {
    await new Umzug({
      migrations,
      storage: new SequelizeStorage({ sequelize: target }),
      context: target,
      logger: undefined,
    }).up({ to: REQUIRED_MIGRATIONS.at(-1) });
  }
  await checkMigrations(target, "PostgreSQL", hint);

  for (const table of TABLES) {
    if (await countRows(target, table)) {
      throw new MigrationError(`The PostgreSQL database already has data in "${table}".\n${hint}`);
    }
  }
}

async function copyTable(source: Sequelize, target: Sequelize, table: string, transaction: Transaction) {
  const sourceColumns = Object.keys(await source.getQueryInterface().describeTable(table));
  const columns = Object.keys(await target.getQueryInterface().describeTable(table));
  const extraColumns = sourceColumns.filter((name) => !columns.includes(name));
  if (extraColumns.length) {
    console.warn(`WARNING: Not copying columns unknown to Ilmomasiina in "${table}": ${extraColumns.join(", ")}`);
  }

  // JSON columns are returned differently by MySQL and MariaDB, so always read them as text.
  const jsonColumns = JSON_COLUMNS[table] ?? [];
  const sourceSelect = columns.map((name) => {
    const quoted = quote(source, name);
    return jsonColumns.includes(name) ? `CAST(${quoted} AS CHAR) AS ${quoted}` : quoted;
  });
  const rows = await select(source, `SELECT ${sourceSelect.join(", ")} FROM ${quote(source, table)}`);
  for (const row of rows) {
    for (const name of jsonColumns) row[name] = JSON.parse(row[name] as string);
  }

  // Let PostgreSQL convert the values to the correct types.
  const tableName = quote(target, table);
  const columnNames = columns.map((name) => quote(target, name)).join(", ");
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    // Unlike MySQL, PostgreSQL doesn't allow NUL characters in text.
    const chunkJson = JSON.stringify(rows.slice(i, i + CHUNK_SIZE), (_key, value: unknown) =>
      typeof value === "string" ? value.replaceAll("\0", "") : value,
    );
    await target.query(
      `INSERT INTO ${tableName} (${columnNames})
      SELECT ${columnNames} FROM json_populate_recordset(NULL::${tableName}, $1::json)`,
      { bind: [chunkJson], transaction },
    );
  }

  if (TABLES_WITH_SEQUENCES.includes(table)) {
    await target.query(
      `SELECT setval(
        pg_get_serial_sequence('${tableName}', 'id'),
        (SELECT COALESCE(MAX(id), 0) + 1 FROM ${tableName}),
        false
      )`,
      { transaction },
    );
  }
}

async function main() {
  if (sourceConfig.dialect !== "mysql" && sourceConfig.dialect !== "mariadb") {
    throw new MigrationError("DB_DIALECT and other DB_* variables must be set to the old MySQL/MariaDB database.");
  }
  const source = new Sequelize({ ...sourceConfig, logging: false });
  const target = connectTarget();
  await checkConnection(source, "MySQL/MariaDB");
  await checkConnection(target, "PostgreSQL");

  await checkMigrations(source, "MySQL/MariaDB", "Start Ilmomasiina 2.2.0 on it once, then stop it and try again.");
  await prepareTarget(target);

  const mixedCase = await target.transaction(async (transaction) => {
    for (const table of TABLES) {
      console.log(`Copying "${table}"...`);
      await copyTable(source, target, table, transaction);
    }
    // Checked at the end to also detect changes during the migration.
    for (const table of TABLES) {
      const expected = await countRows(source, table);
      const actual = await countRows(target, table, transaction);
      if (actual !== expected) {
        throw new MigrationError(
          `Row counts differ in "${table}": ${expected} in MySQL/MariaDB, ${actual} in PostgreSQL.\n` +
            "Make sure Ilmomasiina is not running.",
        );
      }
      console.log(`Copied ${actual} rows to "${table}"`);
    }
    return select<{ email: string }>(target, `SELECT email FROM "user" WHERE email <> lower(email)`, transaction);
  });

  if (mixedCase.length) {
    console.warn(
      [
        "WARNING: Admin logins are now case-sensitive. These users must type their email exactly like this:",
        ...mixedCase.map(({ email }) => `- ${email}`),
      ].join("\n"),
    );
  }

  console.log("Migration successful.");
  // The data has already been committed, so don't report errors from closing as a failed migration.
  await Promise.allSettled([source.close(), target.close()]);
}

main().catch((err) => {
  // Don't print entire database errors, as they contain personal data from the query.
  console.error(`ERROR: ${err instanceof MigrationError ? err.message : String(err)}`);
  console.error("Migration failed. No data was copied.");
  process.exit(1);
});
