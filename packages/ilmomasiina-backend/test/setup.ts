import { faker } from "@faker-js/faker";
import { afterAll, afterEach, beforeAll, beforeEach, RunnerTaskBase, vi } from "vitest";

import initApp from "../src/app";
import EmailService from "../src/mail";
import setupDatabase, { closeDatabase } from "../src/models";
import { testUser } from "./testData";

const needsDb = (suite: RunnerTaskBase) => suite.name.includes("test/routes");
const needsApi = (suite: RunnerTaskBase) => suite.name.includes("test/routes");

// Common setup for all backend test files: initialize Sequelize & Fastify, tear down at test end.
beforeAll(async (suite) => {
  if (needsDb(suite)) {
    global.sequelize = await setupDatabase();
  } else {
    global.sequelize = undefined as any;
  }
  if (needsApi(suite)) {
    global.server = await initApp();
  } else {
    global.server = undefined as any;
  }
});
afterAll(async () => {
  if (sequelize) {
    await closeDatabase();
    global.sequelize = undefined as any;
  }
  if (server) {
    await server.close();
    global.server = undefined as any;
  }
});

beforeEach(async () => {
  // Ensure deterministic test data.
  faker.seed(133742069);

  if (sequelize) {
    // Delete test data that can conflict between tests.
    await sequelize.getQueryInterface().bulkDelete("user", {}, { truncate: true, cascade: true } as any);
    // Event truncation cascades to all other event data:
    await sequelize.getQueryInterface().bulkDelete("event", {}, { truncate: true, cascade: true } as any);
    await sequelize.getQueryInterface().bulkDelete("auditlog", {}, { truncate: true, cascade: true } as any);

    // Create a test user to ensure full functionality.
    global.adminUser = await testUser();

    // Create a token for the admin.
    global.adminToken = server.adminSession.createSession(global.adminUser);
  }
});

// Mock email sending: ensure no actual email is sent and allow checking for calls.
beforeAll(() => {
  global.emailSend = vi.spyOn(EmailService, "send").mockImplementation(async () => {});
});
afterEach(() => {
  emailSend.mockClear();
});

// Allow silencing console logs
beforeAll(() => {
  global.consoleLog = vi.spyOn(console, "log");
  global.consoleWarn = vi.spyOn(console, "warn");
  global.consoleError = vi.spyOn(console, "error");
});
afterEach(() => {
  consoleLog.mockClear();
  consoleWarn.mockClear();
  consoleError.mockClear();
});
