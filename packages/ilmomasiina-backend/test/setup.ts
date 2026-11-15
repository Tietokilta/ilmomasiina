import { faker } from "@faker-js/faker";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, expect, RunnerTaskBase, vi } from "vitest";

import type { ErrorCode, ErrorResponse } from "@tietokilta/ilmomasiina-models";
import initApp from "../src/app";
import setupDatabase, { closeDatabase, Db } from "../src/db";
import { settingTable } from "../src/db/schema";
import EmailService from "../src/mail";
import { createDefaultSettings } from "../src/models/setting";
import type { InjectResponse } from "./routes/api";
import { testUser } from "./testData";

const needsDb = (suite: RunnerTaskBase) => suite.name.includes("test/routes");
const needsApi = (suite: RunnerTaskBase) => suite.name.includes("test/routes");

// Handles for teardown. Vitest isolates test files, so these stay unset in files that don't need them.
let db: Db | undefined;
let app: FastifyInstance | undefined;

// Common setup for all backend test files: initialize the database & Fastify, tear down at test end.
// eslint-disable-next-line no-empty-pattern -- vitest requires a destructured argument
beforeAll(async ({}, suite) => {
  if (needsDb(suite)) {
    db = await setupDatabase();
    // Drop the trigger that prevents deleting payments to allow test data to be reset.
    await db.execute(sql`DROP TRIGGER IF EXISTS payment_prevent_delete ON payment`);
    // Reset settings left by previous runs, as initApp refuses to start if they don't match the environment.
    await db.delete(settingTable);
    await createDefaultSettings();
  }
  if (needsApi(suite)) {
    app = await initApp();
    global.server = app;
  }
});
afterAll(async () => {
  await app?.close();
  await closeDatabase();
});

// Spies are restored before each test (restoreMocks), so recreate them here.
beforeEach(() => {
  // Mock email sending: ensure no actual email is sent and allow checking for calls.
  global.emailSend = vi.spyOn(EmailService, "send").mockImplementation(async () => {});
  // Allow silencing console logs
  global.consoleLog = vi.spyOn(console, "log");
  global.consoleWarn = vi.spyOn(console, "warn");
  global.consoleError = vi.spyOn(console, "error");
});

beforeEach(async () => {
  // Ensure deterministic test data.
  faker.seed(133742069);

  if (db) {
    // Delete test data that can conflict between tests. Event truncation cascades to all other event data.
    await db.execute(sql`TRUNCATE "user", "payment", "event", "auditlog" CASCADE`);

    // Create a test user to ensure full functionality.
    global.adminUser = await testUser();

    // Create a token for the admin.
    global.adminToken = server.adminSession.createSession(global.adminUser);
  }
});

expect.extend({
  toBeApiError(received: unknown, expectedStatus: number, expectedCode?: ErrorCode) {
    if (!Array.isArray(received) || received.length !== 2) {
      throw new Error("toBeApiError matcher expects an array of [data, response]");
    }
    const [data, response] = received as [ErrorResponse | null, InjectResponse];
    if (response.statusCode !== expectedStatus) {
      return {
        pass: false,
        message: () => `Expected status code ${expectedStatus}, but received ${response.statusCode}`,
        expected: expectedStatus,
        actual: response.statusCode,
      };
    }
    if (expectedCode && data?.code !== expectedCode) {
      return {
        pass: false,
        message: () => `Expected error code '${expectedCode}', but received '${data?.code}'`,
        expected: expectedCode,
        actual: data?.code,
      };
    }
    return {
      pass: true,
      message: () => "Received expected API error",
    };
  },
});
