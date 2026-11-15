# Migration

This file documents:

- Upgrading a database from the Sequelize-based versions to the Drizzle-based ones
- The migration from MySQL/MariaDB to PostgreSQL for Ilmomasiina v3+
- The migration from Athene's Ilmomasiina to Ilmomasiina v2+

## Upgrading from Sequelize-based versions

Versions that use Drizzle ORM take over databases created by the Sequelize-based versions automatically on first
start. Before upgrading:

1. Start the last Sequelize-based version once, so that all of its migrations (up to `0012-add-settings`) have been
   run.
2. Make a backup of the database. The first start changes it, and there is no automatic way back.
3. Make sure the database user has the `CREATE` privilege on the database. The owner of the database has it. For
   other users, run as a database superuser:
   ```sql
   GRANT CREATE ON DATABASE ilmomasiina TO ilmo_user;
   ```
   The migrations are recorded in a schema named `drizzle`, and the privilege is needed on every start.

## Migration from MySQL/MariaDB to PostgreSQL

Ilmomasiina 3.0 only supports PostgreSQL. If you're using MySQL/MariaDB with Ilmomasiina 2.x, follow the [guide in the 2.x branch](https://github.com/Tietokilta/ilmomasiina/blob/2.x/docs/migration.md) to migrate your data over to a PostgreSQL database before proceeding with the upgrade to Ilmomasiina 3.x.

**If you run Ilmomasiina in Azure, you most likely already have a PostgreSQL database and can skip this process.**

## Migration from Athene's Ilmomasiina

If you're still using Athene's Ilmomasiina version, you'll need to run some manual migrations steps before
Ilmomasiina's built-in migrations can take over.

**The below SQL script is written for MySQL/MariaDB.** That means what you need to do depends on your current database:

- **If you already use PostgreSQL**, ask your favorite AI to convert the script for PostgreSQL. After running the script, you can directly start the latest version of Ilmomasiina 3.x.

- **If you use MySQL/MariaDB**, run the script, then follow the [aforementioned guide](https://github.com/Tietokilta/ilmomasiina/blob/2.x/docs/migration.md) to migrate your data. This migration requires Ilmomasiina 2.x, because Ilmomasiina 3.x does not support MySQL/MariaDB.

**Please make full backups of your data before proceeding with this migration.**

```sql
-- add slug support

ALTER TABLE `event`
ADD `slug` VARCHAR(255) NOT NULL AFTER `title`;
UPDATE `event`
SET `slug` = CONVERT(`id`, CHAR);
ALTER TABLE `event`
ADD CONSTRAINT UNIQUE (`slug`);

-- change ids to randomized strings

ALTER TABLE `question`
DROP CONSTRAINT `question_ibfk_1`;
ALTER TABLE `quota`
DROP CONSTRAINT `quota_ibfk_1`;
ALTER TABLE `signup`
DROP CONSTRAINT `signup_ibfk_1`;
ALTER TABLE `answer`
DROP CONSTRAINT `answer_ibfk_1`,
DROP CONSTRAINT `answer_ibfk_2`;

ALTER TABLE `event`
MODIFY `id` CHAR(12) NOT NULL;
ALTER TABLE `question`
MODIFY `id` CHAR(12) NOT NULL,
MODIFY `eventId` CHAR(12) NOT NULL;
ALTER TABLE `quota`
MODIFY `id` CHAR(12) NOT NULL,
MODIFY `eventId` CHAR(12) NOT NULL;
ALTER TABLE `signup`
MODIFY `id` CHAR(12) NOT NULL,
MODIFY `quotaId` CHAR(12) NOT NULL;
ALTER TABLE `answer`
MODIFY `signupId` CHAR(12) NOT NULL,
MODIFY `questionId` CHAR(12) NOT NULL;

ALTER TABLE `question`
ADD FOREIGN KEY `question_ibfk_1` (`eventId`) REFERENCES `event` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `quota`
ADD FOREIGN KEY `quota_ibfk_1` (`eventId`) REFERENCES `event` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `signup`
ADD FOREIGN KEY `signup_ibfk_1` (`quotaId`) REFERENCES `quota` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `answer`
ADD FOREIGN KEY `answer_ibfk_1` (`signupId`) REFERENCES `signup` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
ADD FOREIGN KEY `answer_ibfk_2` (`questionId`) REFERENCES `question` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- add reordering support to questions and quotas

ALTER TABLE `question`
ADD `order` INTEGER NOT NULL AFTER `eventId`;
ALTER TABLE `quota`
ADD `order` INTEGER NOT NULL AFTER `eventId`;

-- add listed attribute

ALTER TABLE `event`
ADD `listed` BOOLEAN NOT NULL DEFAULT 1 AFTER `draft`;

-- store status and position in signups

ALTER TABLE `signup`
ADD `status` ENUM('in-quota', 'in-open', 'in-queue') DEFAULT NULL AFTER `confirmedAt`,
ADD `position` INTEGER DEFAULT NULL AFTER `status`;

-- allow events without signup and vice versa

ALTER TABLE `event`
MODIFY `date` DATETIME DEFAULT NULL,
MODIFY `registrationStartDate` DATETIME DEFAULT NULL,
MODIFY `registrationEndDate` DATETIME DEFAULT NULL;

-- add event categories

ALTER TABLE `event`
ADD `category` VARCHAR(255) NOT NULL DEFAULT '' AFTER `webpageUrl`;

-- make names optional in signups

ALTER TABLE `event`
ADD `nameQuestion` BOOLEAN NOT NULL DEFAULT 1 AFTER `signupsPublic`,
ADD `emailQuestion` BOOLEAN NOT NULL DEFAULT 1 AFTER `signupsPublic`;

-- allow hiding names in signups

ALTER TABLE `signup`
ADD `namePublic` BOOLEAN NOT NULL DEFAULT 0 AFTER `lastName`;
-- keep names public in previously existing signups
UPDATE `signup`
SET `namePublic` = 1;

-- ensure unlimited quotas are stored as size=NULL instead of size=0

UPDATE `quota`
SET `size` = NULL WHERE `size` = 0;

```
