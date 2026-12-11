# Installation

This file contains installation and customization instructions for Ilmomasiina,
both for [production](#production) and [development](#development).

## Customization

> [!IMPORTANT]
> The `dev` branch is currently used for major changes upcoming to Ilmomasiina 3.0. Significant instability and
> breaking changes are expected. If you maintain a fork of Ilmomasiina, we **strongly recommend** tracking `2.x` until
> 3.0 is more stable.
>
> We expect to release a stable version of Ilmomasiina 3.x in January 2027 that will allow making most
> customizations from the UI, removing the need for most users to fork Ilmomasiina.

If you want to change any of the following, you'll need to modify the code slightly and
build your own Docker image (if using Docker):

- Hosting in a subfolder (instead of directly at `https://ilmo.your.domain/`)
- Colors ([`packages/ilmomasiina-frontend/src/styles/_definitions.scss`](../packages/ilmomasiina-frontend/src/styles/_definitions.scss))
- Header logo (`packages/ilmomasiina-frontend/src/assets/logo.svg`) (can also be disabled from `_definitions.scss`)
- Favicon (`packages/ilmomasiina-frontend/public/*.png`)
- Header title (build args or [`packages/ilmomasiina-frontend/src/branding.ts`](../packages/ilmomasiina-frontend/src/branding.ts))
- Footer links (build args or [`packages/ilmomasiina-frontend/src/branding.ts`](../packages/ilmomasiina-frontend/src/branding.ts))
- Translations (`packages/ilmomasiina-*/src/locales/*.json`)

You can of course make further UI changes, but that is not documented.

How build arguments are passed depends on your build method:
- [GitHub Actions](#github-actions): Workflow YAML file
- [Docker Compose](#docker-compose): Compose YAML file
- [Local Docker build](#local-docker-build): build command

**Note:** If you fix bugs or add functionality, it would be *very* appreciated to
create a pull request to the Tietokilta repository so we can potentially integrate them
in our version. That also reduces your maintenance work when upgrading.

### Building customized Docker images

#### GitHub Actions

The easiest way to build and host your Docker image is using GitHub Actions. Your public repos
have free Actions time. The repository contains a workflow called
[`docker-build.yml`](../.github/workflows//docker-build.yml) that can easily be customized with
variables to build and push an image for your organization.

Simply [enable GitHub Actions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#managing-github-actions-permissions-for-your-repository)
for your fork and modify the `env` block in `docker-build.yml` as instructed.
You'll also need to change the repository name in `jobs.docker.if` to ensure the workflow runs -
it's automatically disabled on forks to avoid unnecessary errors.

With the current workflow setup, the following trigger an image build:
- `prod` branch pushes tags `prod` and `latest`
- `staging` branch pushes tag `staging`
- tags starting with `v` push semver tags (`major`, `major.minor` and full version)

#### Local Docker build

You can of course also build images locally.

```
docker build \
  --build-arg BRANDING_HEADER_TITLE_TEXT='Kilta ry ilmomasiina' \
  --build-arg BRANDING_HEADER_TITLE_TEXT_SHORT='Ilmomasiina' \
  --build-arg BRANDING_FOOTER_GDPR_TEXT='Tietosuoja' \
  --build-arg BRANDING_FOOTER_GDPR_LINK='https://example.com' \
  --build-arg BRANDING_FOOTER_HOME_TEXT='Kotisivu' \
  --build-arg BRANDING_FOOTER_HOME_LINK='https://example.com' \
  --build-arg BRANDING_LOGIN_PLACEHOLDER_EMAIL='admin@example.com' \
  -t ilmomasiina .
```

You can then use `docker push` to a host of your choice, or run the container locally.

## Production

There are a few ways to run Ilmomasiina in production.

An [Azure Web App](#deployment-in-azure) is the method used by Tietokilta, and is recommended for most users. It is easy to set up and maintain, and Azure gives free credits to non-profits.

You can also run Ilmomasiina [on your own server](#deployment-on-your-own-server). We officially support running Ilmomasiina in Docker, though you can also run it without Docker.

### Prerequisites

- Whichever way you go, you'll need to bring your own [email service](#email-sending).
- You'll need a PostgreSQL database. Instructions are in the Azure and non-Azure sections below.
- When running outside Azure, you may also need to setup [reverse proxying](#reverse-proxy) on a web server.

### Generating secrets

You'll need to generate at least two custom secrets for Ilmomasiina, `NEW_EDIT_TOKEN_SECRET` and `FEATHERS_AUTH_SECRET`.

These need to be **different** secure random strings with enough entropy. You can use a password generator and
generate passwords with at least 32 characters, or e.g. run `openssl rand -hex 32` to generate them.

In addition, you'll need a password for your database user, which can be generated in the same way.

### Email sending

Ilmomasiina needs a way to send emails, both for signup confirmation and user passwords.

Mailgun and SMTP providers are currently supported. With minor changes, sending mail could
be also done via Sendgrid or other services. Ilmomasiina uses Nodemailer - PRs welcome.

**Note:** If Ilmomasiina is run without an email provider configured, email contents will
be printed to the console instead. This can be used for debugging.

#### Mailgun

[Mailgun](https://www.mailgun.com/) is relatively cheap and can be enabled via env variables.

- `MAILGUN_API_KEY` = Mailgun API key (created under *Domain settings* &rarr; *Sending API keys*)
- `MAILGUN_DOMAIN` = Authorized sending domain in Mailgun
- `MAILGUN_HOST` = `api.eu.mailgun.net` or `api.mailgun.net` depending on region

#### SMTP

You can configure SMTP servers via env variables.

- `SMTP_HOST` = SMTP server
- `SMTP_PORT` = SMTP port, typically 25, 465 or 587
- `SMTP_USER` = SMTP username
- `SMTP_PASSWORD` = SMTP password
- `SMTP_TLS` = typically `true` if using TLS (port 465), `false` otherwise
    - Requiring STARTTLS is not currently supported - PRs welcome

**Note:** Using your own mail server gets you labelled as spam easily and should be avoided in production. User-facing email providers like Google might also not want you sending automatic email via them.

## Deployment in Azure

Tietokilta uses Azure to run Ilmomasiina. Azure gives credits for free to non-profits which should be enough for this.

Azure recently reduced free credits to $2000, which is barely enough to run a production-grade App Service (P1v2/P0v3).
B-tier App Service Plans have been tried and at least B1 doesn't seem to handle load well.

### Azure Database for PostgreSQL

If you're deploying to Azure, a managed PostgreSQL server there is the easiest option.

1. Log in to the [Azure portal](https://portal.azure.com/).
2. Go to *Create a Resource*, category *Databases*, and choose an *Azure Database for PostgreSQL Flexible Server*.
3. *Basics* step: ([screenshot](./screenshots/db-basics.png))
    - *Subscription:* Choose your subscription, often the *Microsoft Azure Sponsorship*.
    - *Resource group:* Choose freely or create a new one.
    - *Server name:* Choose freely.
    - *Region:* Choose freely, but probably Europe.
    - *PostgreSQL version:* 18
    - *Workload type:* Development
    - *Compute + storage:* Choose *Configure server*, and pick the following:
        - *Cluster options:* Server
        - *Compute tier:* Burstable
        - *Compute size:* Standard_B1ms
        - Tietokilta has been running a B1ms without major issues. It's a *tiny* server, but seems to be doing okay and leaves you more credits for the app itself. You can upgrade to B2s if your budget allows but probably won't need to.
        - Save and close. Make sure the *Estimated total* got updated to something reasonable and shows your Standard_B1ms. The dialog can be glitchy.
    - *Zonal resiliency*: Disabled
    - *Authentication method:* PostgreSQL authentication only
    - *Administrator login:* Choose freely.
    - *Password:* Choose freely, and save this securely somewhere.
    - Leave the rest as default.
4. *Networking* step:
    - *Connectivity method:* Public access
    - Check *Allow public access to this resource through the internet using a public IP address*
    - Check *Allow public access from any Azure service within Azure to this server*
5. *Security* and *Tags* can be skipped. Click *Review + create* and then *Create* to create the server.
6. Wait for your server to be created. If it didn't open automatically, find it by searching for the *Server name*.
7. In the sidebar, under *Settings*, open the *Databases* page.
8. Create a database on that server.
    - The name can be chosen freely.

**Strongly recommended:** Also create a user on the server and grant access to the database. You can technically also
use the PostgreSQL admin user if you don't use the database for anything else, but that is not recommended.

1. Connect to the server from your computer, as shown [below](#connecting-to-your-azure-database-from-your-computer).
2. Create a new user for Ilmomasiina:
    ```sql
    CREATE USER ilmo_user WITH PASSWORD '<add a password here>';
    ```
3. Grant access to the database for the new user:
    ```sql
    GRANT ALL PRIVILEGES ON SCHEMA public TO ilmo_user;
    ```
4. Exit the PostgreSQL session with `exit`.
5. Try signing in with your new user: replace your admin username in the `psql` command with the new user (above: `ilmo_user`).
    ```shell
    psql -h {postgres-server-name}.postgres.database.azure.com -p 5432 -U ilmo_user {database_name}
    ```
If you created a new user, your `DB_USER` and `DB_PASSWORD` will be the username and password set with `CREATE USER`.

If you didn't, your `DB_USER` and `DB_PASSWORD` will be the admin username and password you set in the Azure portal.

#### Connecting to your Azure Database from your computer

You'll need the PostgreSQL client installed on your computer.
- On Ubuntu or Debian, you can install the required dependencies with `sudo apt install postgresql-client`.
- On Windows, we recommend using WSL2 to set up Ubuntu or Debian, then install as above.
- On macOS, you can install the dependencies with Homebrew: `brew install postgresql`.

Then, to connect:
1. In the sidebar, under *Settings*, open the *Networking* page.
2. Under *Firewall rules*, click *Add current client IP address* and save. Wait a bit for the changes to apply.
3. In the sidebar, under *Settings*, open the *Connect* page.
4. Choose your database name in the *Database* dropdown.
5. Under the *Connect from browser or locally* section, copy the `psql` command and run it. It should look something like this:
    ```shell
    psql -h {postgres-server-name}.postgres.database.azure.com -p 5432 -U {admin_user_name} {database_name}
    ```
6. Enter the admin password you set in the Azure portal.
7. You should get a prompt that ends in `=>`.

### Azure Web App

This part is the actual Ilmomasiina app.

1. **Optional:** Build and push a [customized Docker image](#customization), if necessary.
2. Create a [PostgreSQL Server in Azure](#azure-database-for-postgresql) and note the connection details.
3. Log in to the [Azure portal](https://portal.azure.com/).
4. Go to *Create a Resource*, category *Web*, and choose a *Web App*.
5. *Basics* step: ([screenshot](./screenshots/web-app-basics.png))
    - *Subscription:* Choose your subscription, often the *Microsoft Azure Sponsorship*.
    - *Resource group:* Choose freely, use the same as your database, or create a new one.
    - *Name:* Choose freely, will appear in your URLs as `https://{your-app-name}.azurewebsites.net/`.
    - *Publish:* Container
    - *Operating System:* Linux
    - *Region:* Choose freely, but probably same as your database.
    - *Linux Plan:* Reuse an existing one or create a new one.
    - *Pricing plan:* B2 has been tested and isn't very performant. You may want to go for P1v2/P0v3 if your budget allows.
    - *Zone redundancy:* Disabled
6. *Database* step can be skipped, since you already created a database.
7. *Container* step: ([screenshot](./screenshots/web-app-docker.png))
    - *Options:* Single Container
    - *Image Source:* Other container registries
    - *Name:* main *(must leave as default)*
    - *Registry server URL:* `https://ghcr.io`
    - *Image and tag:*  `tietokilta/ilmomasiina:2`
        - This runs the latest stable 2.x version. Major versions typically require manual changes to configuration, so this is recommended.
        - If you want to pin a specific version, replace `2` with the version, e.g. `2.0.0`.
        - You can also use `latest` to run the latest stable version, but this may break your installation when a new major version is released.
        - If you uploaded a customized image, replace `tietokilta/ilmomasiina:2` with your image name, e.g. `yourorg/ilmomasiina:latest`.
        - If you use Docker Hub or Azure Container Registry for a customized image, or require credentials for a private image, change other values accordingly.
8. *Networking* step:
    - *Enable public access:* On
9. *Monitor and secure* and *Tags* can be skipped. Click *Review + create* and then *Create* to create the web app.
10. Wait for your server to be created. If it didn't open automatically, find it by searching for the Web App *Name*.
11. In the sidebar, under *Settings*, open the *Environment variables* page.
12. Read [.env.example](../.env.example). Set relevant variables as *App settings*. You'll need at least:
    - `PORT` and `WEBSITES_PORT` must match (you can set both to 3000)
    - `DB_DIALECT` = `postgres`
    - `DB_HOST` = Domain name of your PostgreSQL server (from *Connect* page)
    - `DB_USER` = username of PostgreSQL user (above: `ilmo_user`)
    - `DB_PASSWORD` = password of PostgreSQL user
    - `DB_DATABASE` = name of PostgreSQL database
    - `DB_SSL` = `true` (required with Azure's default config)
    - `NEW_EDIT_TOKEN_SECRET` = secure random string (see [_Generating secrets_](#generating-secrets))
    - `FEATHERS_AUTH_SECRET` = secure random string (see [_Generating secrets_](#generating-secrets))
    - `MAIL_FROM` = "From" email for system messages
    - `MAILGUN_*` **or** `SMTP_*` for email credentials (see [_Email sending_](#email-sending))
    - `BASE_URL` = `https://{your-app-name}.azurewebsites.net/`
    - `BRANDING_MAIL_FOOTER_TEXT` and `BRANDING_MAIL_FOOTER_LINK` (may be empty)
13. On the *Overview* page, click *Restart* to restart the app and apply the new settings.
14. Access the app at `https://{your-app-name}.azurewebsites.net/`.
15. If something is broken, check the *Log stream* page under *Monitoring*, or read logs via `https://{your-app-name}.scm.azurewebsites.net/`.

## Deployment on your own server

You can also run Ilmomasiina on your own server outside Azure if you want.

- You'll need to set up a PostgreSQL database, and a user with full privileges to the DB. Ilmomasiina will create its schema automatically on startup.

  You can either use [Docker](#postgresql-with-docker) to run PostgreSQL, or install it [directly on your server](#ubuntudebian-postgresql-installation). If you already have a PostgreSQL server, you can use that as well.

- Then, you'll need to deploy the Ilmomasiina app.

  [Docker](#docker-manual) is the recommended and supported way
for this. [Docker Compose](#docker-compose) most likely also works, but we do not actively test it.

  You can also run Ilmomasiina [without Docker](#running-without-docker), but we cannot support this configuration
as it depends a lot on your own machine being set up correctly.

- Depending on your setup, you may also need to set up [reverse proxying](#reverse-proxy) on a web server.

### Database setup

#### PostgreSQL with Docker

Especially for development, running PostgreSQL with Docker may be the easiest option.

Docker Compose can run both your database and the Ilmomasiina app with one command, but **we don't currently test that configuration**. If you want to go this route, head directly to the [Docker Compose](#docker-compose) section below.

1. Create the data directory: `mkdir data`
2. Start a container for PostgreSQL. You can change the values for user/password/DB name; you'll need to put
   those in `.env` later.
    ```shell
    docker run -d \
      --name ilmo_postgres \
      -p 127.0.0.1:5432:5432 \
      -e POSTGRES_USER=ilmo_user \
      -e POSTGRES_PASSWORD=<add a password here> \
      -e POSTGRES_DB=ilmomasiina \
      -v ./data:/var/lib/postgresql \
      postgres:18
    ```
3. If you have the PostgreSQL client installed, try signing in: `psql -h localhost -U ilmo_user ilmomasiina`

#### Ubuntu/Debian PostgreSQL installation

You can also use a PostgreSQL installation on your own Ubuntu/Debian server, especially if you have one already.
Note that if you run Ilmomasiina in Docker, you may need to add `--network host` to the `docker run` command.

1. Install PostgreSQL with `sudo apt install postgresql`
2. PostgreSQL should start automatically. Run `sudo systemctl start postgresql` if necessary.
3. Open a PostgreSQL session with `sudo -u postgres psql`.
4. Create a new user for Ilmomasiina:
    ```sql
    CREATE USER ilmo_user WITH PASSWORD '<add a password here>';
    ```
5. Create the `ilmomasiina` database:
    ```sql
    CREATE DATABASE ilmomasiina WITH OWNER ilmo_user;
    ```
6. Exit the PostgreSQL session with `exit`.
7. Try signing in with your new user: `psql -h localhost -U ilmo_user ilmomasiina`.

#### Ubuntu/Debian MariaDB installation

> [!NOTE]
> Ilmomasiina 3.0 will not support MySQL/MariaDB. Use PostgreSQL for new installations.

You can also use a MySQL/MariaDB installation on your own Ubuntu/Debian server, especially if you have one already.

1. Install MariaDB with `sudo apt install default-mysql-server`
2. MariaDB should start automatically. Run `sudo systemctl start mariadb` if necessary.
3. Open a MariaDB session with `sudo -u root mysql`.
4. Create the `ilmomasiina` database:
    ```sql
    CREATE DATABASE ilmomasiina;
    ```
5. Create a new user for Ilmomasiina:
    ```sql
    CREATE USER 'ilmo_user'@'localhost' IDENTIFIED BY '<add a password here>';
    ```
6. Grant permissions on the new database:
    ```sql
    GRANT ALL PRIVILEGES ON ilmomasiina.* TO 'ilmo_user'@'localhost';
    ```
7. Exit the MariaDB session with `exit`.
8. Try signing in with your new user: `mysql -u ilmo_user -p`
   (don't put your password in the command).

### App deployment

#### Docker Compose

> [!NOTE]
> Currently, we don't actively test this configuration, and the plain Docker method is recommended.

You can use Docker Compose to run both a database and production container locally.

1. Create a `.env` file at the root of this repository. You can copy [.env.example](../.env.example) to begin and read the instructions within.
2. **Optional:** Modify `args` in `docker-compose.prod.yml` for frontend customization.
3. **Optional:** Make [customizations](#customization) in other files if necessary.
4. Run `docker-compose -f docker-compose.prod.yml up` manually or e.g. via `systemd`.
5. Access the app at <http://localhost:8000>.

#### Docker (manual)

If you don't want to use Docker Compose, or already have a database, you can run a plain Docker container locally.

1. Create a `.env` file at the root of this repository. You can copy [.env.example](../.env.example) to begin and read the instructions within.
2. **Optional:** Make [customizations](#customization) in other files if necessary.
    - After this, build your customized image via [GitHub Actions](#github-actions) or [locally](#local-docker-build).
3. Run the container manually or with e.g. `systemd`.
      ```
      docker run -it --rm --init --env-file=.env -p 3000:3000 ghcr.io/tietokilta/ilmomasiina:latest
      ```
    - You might have to add stuff here to e.g. allow database connections.
      - In particular, `--network host` allows connecting to a database running on `localhost` on the host machine. Remove `-p 3000:3000` when using this.
    - This runs a non-customized Tietokilta image from the latest stable version. For other options, replace `ghcr.io/tietokilta/ilmomasiina:latest` with:
      - Non-customized Tietokilta image, pinned version: `ghcr.io/tietokilta/ilmomasiina:2.0.0` (example)
      - Customized image, built in CI or uploaded by you: `ghcr.io/yourorg/ilmomasiina:latest` (example)
      - Locally built image: `ilmomasiina` (what was after `-t` in `docker build`)
4. Access the app at <http://localhost:3000>.

#### Running without Docker

> [!WARNING]
> When you run Ilmomasiina without Docker, we cannot provide support if something goes wrong.
> This configuration depends a lot on your own machine being set up correctly.

You can also set up a production deployment without Docker.

1. Install a suitable Node version (e.g. using nvm).
2. Run `npm install -g pnpm@8` to install pnpm. Then run `pnpm install --frozen-lockfile` to setup cross-dependencies
   between packages and install other dependencies.
3. Create a `.env` file at the root of this repository. You can copy [.env.example](../.env.example) to begin and read the instructions within.
4. **Optional:** Make [customizations](#customization) in other files if necessary.
5. Run `npm run clean` followed by `npm run build`.
6. Use e.g. `systemd` or `pm2` (`npm install -g pm2`) to run the server process:
    ```
    node packages/ilmomasiina-backend/dist/bin/server.js
    ```
7. Access the app at <http://localhost:3000>.

### Reverse proxy

If you want to serve ilmomasiina from a subdirectory of your website, you need to set up reverse proxying.

This will also require changing the `PATH_PREFIX` env variable when building the frontend or container.

The examples assume `/ilmo/` is the subdirectory and `PORT` is 3000 - adjust accordingly if needed.

The examples use the backend server to serve the frontend files, which is less efficient than using
a proper web server to serve them. (PRs welcome with instructions on how to set up a better method.)

#### Apache + `mod_proxy`

This approach requires access to Apache config.

```apache
# proxy https://your.website/ilmo/whatever to http://127.0.0.1:3000/whatever
<Location "/ilmo/">
  ProxyPass "http://127.0.0.1:3000/"
</Location>
```

#### Apache + `mod_rewrite`

This approach works both in `.htaccess` (with suitable `AllowOverride`s) or Apache config.
In Apache config, you may need to change the rules slightly.

It can use either the backend server or Apache to also serve the frontend files.
If Apache is to be used, the built frontend must be placed in the folder. **(untested)**

```apache
RewriteEngine On

# redirect https://your.website/ilmo to https://your.website/ilmo/
RewriteBase /
RewriteRule ^ilmo$ ilmo/ [NC,R=301,L]

# always proxy https://your.website/ilmo/ to http://127.0.0.1:3000/
RewriteRule ^ilmo/(.*)$ http://127.0.0.1:3000/$1 [P,L]

# proxy https://your.website/ilmo/whatever to http://127.0.0.1:3000/whatever,
# but only if the file doesn't exist in the webroot
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ilmo/(.*)$ http://127.0.0.1:3000/$1 [P,L]
```

## Development

In development, we recommend [running *without* Docker](#running-without-docker-1). It's easier to use in most cases,
but you'll need to [set up your own database](#database-setup). That, on the other hand, is easiest to do [with Docker](#postgresql-with-docker).

There's also a [Docker Compose setup](#docker-compose-1) with some significant drawbacks.

### Running without Docker

1. Install a suitable Node version (e.g. using nvm).
2. Install a database.
    - See [_Database setup_](#database-setup) for instructions on setting up PostgreSQL.
    - You can also use Docker for a database.
3. Create a `.env` file at the root of this repository. You can copy [.env.example](../.env.example) to begin and read the instructions within.
4. Run `npm install -g pnpm@8` to install pnpm. Then run `pnpm install --frozen-lockfile` to setup cross-dependencies
   between packages and install other dependencies.
5. Run `npm start` or `pnpm start`. This will start the frontend and backend dev servers in parallel.
    - If you want cleaner output, you can run `npm start` separately in `packages/ilmomasiina-frontend` and
      `packages/ilmomasiina-backend`.
    - Alternatively, you can use `pnpm run --filter=@tietokilta/ilmomasiina-frontend start`
      (and similar for the backend).
6. Access the app at <http://localhost:3000>.

### Docker Compose

The entire development setup can also be run within Docker using Docker Compose. The
[docker-compose dev setup](../docker-compose.yml) is located at the root of this repository, and contains a
pre-configured PostgreSQL server, so an external database server is not required.

1. Create a `.env` file at the root of this repository. You can copy [.env.example](../.env.example) to begin and read the instructions within.
2. Go to the repository root and run `docker-compose up`. This builds the dev container and starts the frontend and
   backend servers in parallel.
3. Access the app at <http://localhost:3000>.

Due to how the dev Docker is set up, you will still need to rebuild the development image if you change the
dependencies, package.json or ESLint configs. You'll also need Node.js and pnpm installed locally to do that.

### Test database setup

To run tests, you'll likely want another test database so test data doesn't clutter your manual development database.

1. Follow the same steps as in [the usual database setup](#database-setup), but name the database something different. This example uses `ilmo_test`.
2. Create a `.env.test` file at the root of this repository. Assuming your test database runs on the same database server, just put this in:
    ```shell
    DB_DATABASE=ilmo_test
    THIS_IS_A_TEST_DB_AND_CAN_BE_WIPED=1
    ```
    - The latter line is required to avoid accidental loss of data, because the test suite truncates all database
      tables whenever you run `npm test`. **Make absolutely sure you're not using an important database for testing.**
      You most likely want to move your regular database configs to `.env.development` or `.env.production`, and copy
      the necessary bits over to `.env.test`.
