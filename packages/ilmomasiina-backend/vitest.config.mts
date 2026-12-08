import dotenvFlow from "dotenv-flow";
import path from "path";
import { defineConfig } from "vitest/config";

import { envBoolean } from "./src/util/config.js";

// Don't import ./src/config here: the config bundler ignores tsconfig paths, so it would load ilmomasiina-models
// from its build output, which may be missing or outdated.
dotenvFlow.config({ path: path.resolve(import.meta.dirname, "../..") });

if (!envBoolean("THIS_IS_A_TEST_DB_AND_CAN_BE_WIPED", false)) {
  throw new Error(
    "THIS_IS_A_TEST_DB_AND_CAN_BE_WIPED=1 must be set to run tests.\n" +
      "Warning: Your database is cleared whenever you run tests.",
  );
}

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    setupFiles: ["test/setup.ts"],
    // Running in parallel causes conflicts between global test resources.
    fileParallelism: false,
    // Restore vi.spyOn() spies before each test, so mocks set up in tests don't leak. Shared spies are set up in beforeEach.
    restoreMocks: true,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
    },
  },
});
