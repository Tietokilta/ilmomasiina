# Project goals

Ilmomasiina was started as Tietokilta's fork of Athene's original project. It has seen widespread use in student communities, being managed by volunteers across a wide range of fields and technical skill levels.

A major future goal of the project is to support the various needs of student communities, including branding and localization, without the need to fork the project. Forks tend to get out of date and implement antifeatures. Starting in 3.0.0, forking the project is considered an advanced use case; documentation recommends avoiding it, and users forking the project are expected to be technically competent.

## Backward compatibility and documentation

Focus on backward compatibility for existing users, technical or not:

- Follow the principle of least astonishment.
- Think of the discoverability of features.
- Avoid breaking changes that require technical steps to fix.
- Make sure all features come with documentation: in-app and Markdown.

Importantly, when working with unreleased features, backward compatibility no longer applies.

- If a feature hasn't reached a tagged release, it is not officially supported or used by anyone.
- If a feature hasn't been merged to dev yet, there are definitely no worthwhile deployments. Prefer modifying existing migrations over stacking many fixup ones. Development databases are made to be nuked.

### Documentation

Not every feature is worthwhile to document in every location. Keep the existing detail level and don't document minor features in a section that previously stayed high level. In particular, in-app help text tends to be very short to keep the UI clean.

The developer will often want to reword any user-facing texts.

Technical users forking the repository are expected to understand basics like Docker deployments.

The API is not currently documented in Markdown or OpenAPI, but provides an inline JSON Schema via TypeBox.

### API

The user-side API is exposed as public NPM packages and follows semver. You may add new fields to the API, but they must be optional for existing callers until the next major release. Design API changes such that a client that ignores new fields gets a progressively degraded experience; for example, the default language for an event.

The admin-side API is not considered public and may change without notice, even though it is included in the NPM packages. Most new features involve breaking changes to it, so semver is not realistic.

# Code style

## Format, lint and typecheck

- Always use Prettier to format code. Run `pnpm -w format` after making changes.
- Always run typecheck and ESLint after you're done with changes.
  - Fix all errors in code you authored, including if it requires modifying new files.
  - Don't touch code modified by the user or other agents unless asked explicitly.
  - Errors must be fixed, warnings may be suppressed with a comment stating a good reason.
- Rerun Prettier, typecheck and ESLint before committing if there have been further changes.

## Code quality

- Use strict TypeScript typing wherever possible.
  - Avoid using `any` whenever possible, unless the value is not really used and writing out the type is unnecessarily complex.
  - Use casting via `unknown` when necessary for trivial changes such as incompatible event targets.
- Use comments to explain complex logic. Stay concise, don't repeat what the code already says.
  - Avoid stating facts in comments that are not owned by the code near it.
  - Always stay relevant to the code near the comment. Omit technical details that don't matter to the implementation.
- Avoid unnecessary abstractions, wrapper types, helpers, contexts and selectors. Add them only if they actually simplify duplicated code or clarify complex parts; otherwise, remove or inline them.
- Eagerly to refactor internal types. If a conversion function, mapped type or duplicated code can be avoided by merging, flattening, or otherwise refactoring a type, do it. Remember that anything in a development database is worth zero.
- Look for existing app code that implements the functionality you need. If it exists in another package, route or module, consider moving it to a better location for reuse.
- For functionality that is relatively complex but not unique to the project, look for existing libraries. Suggest options to the user for an informed decision, including writing your own.
- Rely on reasonable assumptions about state outside your function. A function or React hook may fail if called before app initialization or outside a matching Context. Don't build complex placeholders or make all callers check for null if they can't do anything useful with it.
- Don't overengineer for failures. Do not retry requests that shouldn't fail under normal usage or implement complex fallbacks for hopeless situations.

## Technology specifics

- Target browser support is up-to-date Chrome, Firefox and Safari, plus supported ESR/LTS versions of each, roughly comparable to the "Widely available" level. Where possible, use modern web APIs instead of custom code. Latest browsers is acceptable if the functionality degrades gracefully and doesn't hurt UX. Check the `/modern-web-guidance` skill where available.
- We now only support PostgreSQL, and intend to ditch Sequelize for a more modern ORM. Prefer PostgreSQL-native features for performance and simplicity.
- Rely on Fastify/TypeBox schemas for request validation and cleaning and response sanitization. Undeclared properties are not stripped from request bodies, as the schemas don't set `additionalProperties: false`; pick the allowed properties explicitly instead of passing or spreading `request.body` into models. Route handlers may return additional fields when it avoids code bloat and unnecessary object copying.
- If you need user-friendly errors, use Zod for validation and `convertZodError` for react-final-form compatibility; otherwise, use TypeBox's `Value`, as the schemas probably already exist.
- Derive types from TypeBox schemas instead of redeclaring them.
- Write all forms in react-final-form; it's performant and keeps the boilerplate low.
- Prefer react-final-form hooks over `FormSpy`; frontend components do not need to be library-agnostic or composable if it complicates the call site. Use the wrapper hooks already in the project.
- Use Bootstrap's SCSS variables to match Bootstrap's styling. For theme/branding colors, use the settings-derived CSS variables instead.
- Do not rely on CSS to hide elements from JSX, just render them conditionally.
- Tests: use fixed values for things that are likely to cause flakiness. Faker-generated random data is good for nondeterminism and should be used for most fields.

## Security assumptions

- Never trust non-admin end users. Strictly validate all input and assume adversarial input. Fastify schemas are a good start and trustworthy, but make sure to cover cases they cannot.
- Do not overengineer protection against admin users. Denial of service is not a concern from the small group of volunteers that has that access.
- Still implement reasonable checks for admin users, especially audit logging of actions.
- Follow privacy best practices. Avoid storing or exposing personally identifiable information unnecessarily.

# Common footguns

- Always import via either relative paths or package names. Paths starting with `src` fail after compilation.
- Cross-package imports resolve to `src/*.ts` through tsconfig `paths` in tsc, tsx, Vite and Vitest. Config files like `vitest.config.mts` are read before `paths` is understood and cannot properly resolve cross-package imports.
- If typecheck reports errors that don't make sense, such as missing locale keys that exist, a stale `tsconfig.tsbuildinfo` is the likely cause. Run `pnpm -w clean` and recheck.
- Don't stop servers with `pkill -f` or `pgrep -f`: the pattern matches your own shell and kills it.
- `.env` files may contain unescaped `<>` for email addresses. Don't attempt to source them in a shell without checking with `grep`.

# Project structure

- The project is an event signup system with upcoming support for payments.
- This is a monorepo managed structured as a pnpm workspace. It contains the following packages, under `packages/ilmomasiina-*`:
  - `@tietokilta/ilmomasiina-backend`: The backend server, running on Node.
  - `@tietokilta/ilmomasiina-frontend`: The frontend web application, built with React and Vite.
  - `@tietokilta/ilmomasiina-client`: Shared client library with API helpers, React hooks, and locale strings.
    - No UI components go in this package; those belong in the frontend. This package does not depend on an UI library, only React.
    - Locale strings and state management for the Events, SingleEvent and EditSignup routes belong here.
  - `@tietokilta/ilmomasiina-models`: Shared TypeScript types and JSON schemas for the API, built with Typebox.
    - No backend implementation details, such as database models that are invisible to the API. Those belong in the backend.
- All UI strings belong in `packages/ilmomasiina-*/src/locales`, and are localized in Finnish and English.

See `docs/project-structure.md` for a more detailed breakdown.

# Commands

- `pnpm -w format`: Format all files in the repository using Prettier.
- `pnpm -w typecheck`: Run TypeScript type checking for the entire repository.
  - `pnpm --filter @tietokilta/ilmomasiina-backend typecheck`: Run type checking only for the backend (if you only modified the backend package).
- `pnpm -w test`: Run tests for all packages in the repository using Vitest. Only the backend has tests, and they need Postgres.
  - `pnpm --filter @tietokilta/ilmomasiina-backend test`: Run tests only for the backend.
- `pnpm -w lint`: Lint all files in the repository using ESLint.
  - There is no per-package lint command.
- `pnpm -w clean`: Clean build artifacts from all packages in the repository.

# Test environment

- Backend tests need PostgreSQL, typically configured in `.env.test`.
  - If you get `ECONNREFUSED`, ensure the Postgres server is running. Don't skip them.
  - If you don't have a Postgres server for testing, ask the user to set one up. Docker is a good option.
- The test setup wipes the test DB, including settings and users, and creates a fixed admin (`TEST_ADMIN_EMAIL` / `TEST_ADMIN_PASSWORD` in `packages/ilmomasiina-backend/test/testData.ts`). Use that admin to log in manually.
- `pnpm -w test` runs only backend tests. The frontend currently has no unit tests, so check frontend changes in a browser.
  - The user may run a dev server on ports 3000/3001. Never use or kill it. Start your own on other ports against the test DB: `set -a; . ./.env.test; set +a; PORT=3100 DEV_BACKEND_PORT=3101 BASE_URL=http://localhost:3100 pnpm start`.
  - Running the backend tests wipes data the dev server relies on. Recreate the admin by running the tests again.
  - The first page load is slow while Vite optimizes dependencies.
  - For headless browser checks, drive `/usr/bin/chromium --headless=new --remote-debugging-port=…` over CDP using Node's built-in WebSocket. Don't add dependencies for this until we decide on a proper frontend testing framework.
