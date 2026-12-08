import react from "@vitejs/plugin-react";
import dotenvFlow from "dotenv-flow";
import path from "path";
import { defineConfig } from "vite";
import { checker } from "vite-plugin-checker";

// Load environment variables from .env files (from the root of repository)
dotenvFlow.config({ path: path.resolve(import.meta.dirname, "../..") });

// Default to 127.0.0.1:3001 for the backend.
// Use the dev-only variable DEV_BACKEND_PORT for this, keeping PORT always for the user-facing port.
const HOST = process.env.HOST || "127.0.0.1";
const BACKEND_PORT = Number(process.env.DEV_BACKEND_PORT) || 3001;
const FRONTEND_PORT = Number(process.env.PORT) || 3000;

const PATH_PREFIX = process.env.PATH_PREFIX || "";
if (PATH_PREFIX.endsWith("/")) {
  console.error("PATH_PREFIX must omit the final /");
  process.exit(1);
}

const API_URL = process.env.API_URL || "";

/** config.define takes literal JavaScript code to be search-and-replaced into the build.
 *
 * Therefore we need to quote string values, which is easiest done using JSON.stringify.
 */
function quoteValues(values: Record<string, string | number | boolean | string[]>) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]));
}

export default defineConfig(({ mode }) => ({
  server: {
    host: HOST,
    port: FRONTEND_PORT,
    strictPort: true,
    proxy: {
      "/api": {
        target: `http://${HOST}:${BACKEND_PORT}`,
      },
    },
  },

  base: `${PATH_PREFIX}/`,

  resolve: {
    tsconfigPaths: true,
  },

  build: {
    outDir: "build",
    sourcemap: true,
  },

  css: {
    preprocessorOptions: {
      scss: {
        // Silence deprecation warning spam from Bootstrap for now.
        // https://github.com/twbs/bootstrap/issues/40962
        silenceDeprecations: ["import", "color-functions", "global-builtin", "if-function"],
      },
    },
  },

  define: quoteValues({
    DEV: mode === "development",
    PROD: mode === "production",
    TEST: mode === "test",

    SENTRY_DSN: process.env.SENTRY_DSN || "",

    PATH_PREFIX,
    API_URL,
  }),

  plugins: [
    react(),
    {
      // Points the icon links in index.html at the API. Must match `apiUrl` in src/paths.ts.
      name: "ilmo-api-url",
      transformIndexHtml: {
        order: "pre",
        handler: (html) => html.replaceAll("%ILMO_API_URL%", API_URL || `${PATH_PREFIX}/api`),
      },
    },
    checker({
      // We already do type checking & linting separately in CI
      enableBuild: false,
      // Use a reference-less tsconfig that checks depended packages from source without emitting.
      // Build mode would emit to the same outputs as `pnpm typecheck`, clashing with it.
      typescript: {
        tsconfigPath: "tsconfig.checker.json",
      },
      // ESLint needs to be told where to find our code
      eslint: {
        lintCommand: "eslint packages",
        // Override the working directory for ESLint to the root of the repository so config loads correctly.
        // This only works in dev mode, but we don't run the checker plugin at build time anyway.
        watchPath: path.resolve(import.meta.dirname, "../../packages"),
        dev: {
          overrideConfig: {
            cwd: path.resolve(import.meta.dirname, "../.."),
          },
        },
      },
    }),
  ],
}));
