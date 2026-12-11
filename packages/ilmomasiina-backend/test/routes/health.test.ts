import { beforeEach, describe, expect, test, vi } from "vitest";

import { HealthResponse, PrereleaseType, UpdateCheckError } from "@tietokilta/ilmomasiina-models";
import * as packageJson from "../../package.json";
import { prereleaseType as actualPrereleaseType } from "../../src/cron/checkForUpdates";

describe("getServerHealth", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  async function setupAndCallHandler({
    prereleaseType = null,
    ignorePrereleaseBuild = false,
    ignoreMysqlDeprecation = false,
    dbDialect = "postgres",
    updateAvailable = null,
    updateCheckError = null,
  }: {
    prereleaseType?: PrereleaseType | null;
    ignorePrereleaseBuild?: boolean;
    ignoreMysqlDeprecation?: boolean;
    dbDialect?: string;
    updateAvailable?: string | null;
    updateCheckError?: UpdateCheckError | null;
  }) {
    vi.doMock("../../src/cron/checkForUpdates", () => ({
      currentVersion: "2.0.0",
      getUpdateAvailable: () => updateAvailable,
      getUpdateCheckError: () => updateCheckError,
      prereleaseType,
    }));
    vi.doMock("../../src/config", () => ({
      default: {
        ignorePrereleaseBuild,
        ignoreMysqlDeprecation,
      },
    }));
    vi.doMock("../../src/models", () => ({
      getSequelize: () => ({ getDialect: () => dbDialect }),
    }));

    const { default: getServerHealth } = await import("../../src/routes/admin/health/getServerHealth");

    const mockResponse = { status: vi.fn().mockReturnThis() };
    const result = await getServerHealth({} as any, mockResponse as any);

    expect(mockResponse.status).toHaveBeenCalledExactlyOnceWith(200);
    return result;
  }

  test("returns all null values by default", async () => {
    const result = await setupAndCallHandler({});

    expect(result).toEqual({
      currentVersion: "2.0.0",
      prerelease: null,
      updateAvailable: null,
      updateCheckError: null,
      mysql: false,
    });
  });

  test("returns prerelease type when running prerelease version", async () => {
    const result = await setupAndCallHandler({
      prereleaseType: PrereleaseType.ALPHA,
    });

    expect(result.prerelease).toBe(PrereleaseType.ALPHA);
  });

  test("returns null prerelease when config.ignorePrereleaseBuild is true", async () => {
    const result = await setupAndCallHandler({
      prereleaseType: PrereleaseType.BETA,
      ignorePrereleaseBuild: true,
    });

    expect(result.prerelease).toBeNull();
  });

  test("returns updateAvailable when a new version is available", async () => {
    const result = await setupAndCallHandler({
      updateAvailable: "3.0.0",
    });

    expect(result.updateAvailable).toBe("3.0.0");
  });

  test("returns updateCheckError when version check failed with REQUEST_ERROR", async () => {
    const result = await setupAndCallHandler({
      updateCheckError: UpdateCheckError.REQUEST_ERROR,
    });

    expect(result.updateCheckError).toBe(UpdateCheckError.REQUEST_ERROR);
  });

  test.each(["mysql", "mariadb"])("returns mysql true when using %s database", async (dbDialect) => {
    const result = await setupAndCallHandler({ dbDialect });

    expect(result.mysql).toBe(true);
  });

  test("returns mysql false when config.ignoreMysqlDeprecation is true even with MySQL", async () => {
    const result = await setupAndCallHandler({
      dbDialect: "mysql",
      ignoreMysqlDeprecation: true,
    });

    expect(result.mysql).toBe(false);
  });

  test("returns complete health status with multiple values set", async () => {
    const result = await setupAndCallHandler({
      prereleaseType: PrereleaseType.RC,
      updateAvailable: "2.5.0",
      dbDialect: "mysql",
    });

    expect(result).toEqual({
      currentVersion: "2.0.0",
      prerelease: PrereleaseType.RC,
      updateAvailable: "2.5.0",
      updateCheckError: null,
      mysql: true,
    });
  });
});

describe("GET /api/admin/health", () => {
  test("returns server health", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/admin/health",
      headers: { authorization: adminToken },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<HealthResponse>()).toEqual({
      currentVersion: packageJson.version,
      prerelease: actualPrereleaseType,
      updateAvailable: null,
      updateCheckError: null,
      mysql: sequelize.getDialect() !== "postgres",
    });
  });

  test("requires authentication", async () => {
    const response = await server.inject({ method: "GET", url: "/api/admin/health" });

    expect(response.statusCode).toBe(401);
  });
});
