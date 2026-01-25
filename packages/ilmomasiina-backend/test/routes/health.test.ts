import { beforeEach, describe, expect, test, vi } from "vitest";

import { PrereleaseType, UpdateCheckError } from "@tietokilta/ilmomasiina-models";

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
      getUpdateAvailable: () => updateAvailable,
      getUpdateCheckError: () => updateCheckError,
      prereleaseType,
    }));
    vi.doMock("../../src/config", () => ({
      default: {
        ignorePrereleaseBuild,
        ignoreMysqlDeprecation,
        dbDialect,
      },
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

  test("returns mysql true when using MySQL database", async () => {
    const result = await setupAndCallHandler({
      dbDialect: "mysql",
    });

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
      prerelease: PrereleaseType.RC,
      updateAvailable: "2.5.0",
      updateCheckError: null,
      mysql: true,
    });
  });
});
