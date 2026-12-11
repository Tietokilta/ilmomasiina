# Migration

This file documents:

- The migration from MySQL/MariaDB to PostgreSQL for Ilmomasiina v3+
- The migration from Athene's Ilmomasiina to Ilmomasiina v2+

## Migration from MySQL/MariaDB to PostgreSQL for Ilmomasiina v3.x

Ilmomasiina 3.0 only supports PostgreSQL. If you're using MySQL/MariaDB with Ilmomasiina 2.x, follow these steps
to migrate your data over to a PostgreSQL database.

**If you run Ilmomasiina in Azure, you most likely already have a PostgreSQL database and can skip this process.**

> [!IMPORTANT]
> MySQL uses case-insensitive string comparisons by default, while PostgreSQL uses case-sensitive comparisons.
>
> The following breakage may occur after the migration:
> - Admin logins may become case-sensitive after the migration. The script lists the users with non-lowercase emails.
> - Links to events may stop working if the link uses a different case than the event's slug.
> - Existing signup edit links for very old events, created with Athene's Ilmomasiina, may stop working.

1. Upgrade to Ilmomasiina 2.2.0 and start it once, so that your current database is up to date.
2. Stop Ilmomasiina, and **make a full backup of your data.** Your MySQL/MariaDB database will not be modified, so it suffices as a backup.
3. Create an empty PostgreSQL database and user using any of the methods in the [installation guide](installation.md#database-setup). **Don't start Ilmomasiina on it yet.**
4. Add the new database's details to your `.env` file. Keep the old `DB_*` variables for now:
    ```shell
    # localhost, or, if migrating to Azure, e.g. PG_HOST={postgres-server-name}.postgres.database.azure.com
    PG_HOST=localhost
    # usually 5432 and can be omitted
    #PG_PORT=5432
    # the user you created for Ilmomasiina, or the Azure admin user if you didn't create one
    PG_USER=ilmo_user
    # the password for that user
    PG_PASSWORD=password
    # the database name
    PG_DATABASE=ilmomasiina
    # needed if migrating to Azure, otherwise depends on your server
    #PG_SSL=true
    ```
5. Run the migration script.
    - **If you run Ilmomasiina in Docker**, run the following command:
        ```shell
        docker run -it --rm --init --env-file=.env --network host \
          ghcr.io/tietokilta/ilmomasiina:2.2.0 \
          node packages/ilmomasiina-backend/dist/bin/mysqlToPostgres.js
        ```
    - **If you run Ilmomasiina without Docker**, run the following command:
        ```shell
        node packages/ilmomasiina-backend/dist/bin/mysqlToPostgres.js
        ```
    - If the script fails, fix the problem and run it again.
    - The **Docker Compose** file for Ilmomasiina 2.1 has been broken enough that we cannot provide foolproof instructions here. You'll need to figure out how to modify the Docker command above.
6. Update your `.env` file:
    - Remove the old `DB_*` variables.
    - Set `DB_DIALECT=postgres`.
    - Change all the `PG_` variables you added above to `DB_`.
7. Upgrade to Ilmomasiina 3.x by following its [changelog](https://github.com/Tietokilta/ilmomasiina/blob/v3.0.0/CHANGELOG.md), and start it. Don't start 2.x on the new database.
8. Check that everything works before deleting the old database.

## Migration from Athene's Ilmomasiina to Ilmomasiina v2.x

If you're still using Athene's Ilmomasiina version, you'll need to run some manual migrations steps before
Ilmomasiina's built-in migrations can take over.

The below SQL script is written for MySQL/MariaDB. If you use PostgreSQL, ask your favorite AI to convert it over.

After running the script, start the latest version of Ilmomasiina v2.x to run the built-in migrations.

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
