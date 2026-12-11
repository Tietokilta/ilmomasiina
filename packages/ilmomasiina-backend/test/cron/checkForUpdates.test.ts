import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { UpdateCheckError } from "@tietokilta/ilmomasiina-models";

const fetchSpy = vi.spyOn(global, "fetch");

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  fetchSpy.mockReset();
});

async function setupAndCallCheckForUpdates({
  packageVersion = "2.0.0",
  versionCheckUrl = "https://api.github.com/repos/test/repo/tags",
  fetchMock,
  responseMock,
}: {
  packageVersion?: string;
  versionCheckUrl?: string | null;
  fetchMock?: () => Promise<Response>;
  responseMock?: unknown;
}) {
  vi.doMock("../../package.json", () => ({ version: packageVersion }));
  vi.doMock("../../src/config", () => ({ default: { versionCheckUrl } }));

  if (fetchMock) {
    fetchSpy.mockImplementation(fetchMock);
  } else if (responseMock) {
    fetchSpy.mockResolvedValue({ ok: true, json: async () => responseMock } as Response);
  }

  const {
    default: checkForUpdates,
    getUpdateCheckError,
    getUpdateAvailable,
  } = await import("../../src/cron/checkForUpdates");
  await checkForUpdates();

  return {
    updateAvailable: getUpdateAvailable(),
    updateCheckError: getUpdateCheckError(),
    fetchSpy,
  };
}

describe("checkForUpdates()", () => {
  test("does nothing when config.versionCheckUrl is not set", async () => {
    await setupAndCallCheckForUpdates({
      versionCheckUrl: null,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("sets REQUEST_ERROR when fetch fails", async () => {
    consoleError.mockImplementation(() => {}); // Silence expected error log

    const { updateCheckError, updateAvailable } = await setupAndCallCheckForUpdates({
      fetchMock: async () => {
        throw new Error("Network error");
      },
    });

    expect(updateCheckError).toBe(UpdateCheckError.REQUEST_ERROR);
    expect(updateAvailable).toBeNull();
  });

  test("sets REQUEST_ERROR when response is not ok", async () => {
    consoleError.mockImplementation(() => {}); // Silence expected error log

    const { updateCheckError } = await setupAndCallCheckForUpdates({
      fetchMock: async () => ({ ok: false, status: 404, statusText: "Not Found" }) as Response,
    });

    expect(updateCheckError).toBe(UpdateCheckError.REQUEST_ERROR);
  });

  test("sets REQUEST_ERROR when response JSON parsing fails", async () => {
    consoleError.mockImplementation(() => {}); // Silence expected error log

    const { updateCheckError } = await setupAndCallCheckForUpdates({
      fetchMock: async () => ({ ok: true, json: () => Promise.reject(new Error("Invalid JSON")) }) as Response,
    });

    expect(updateCheckError).toBe(UpdateCheckError.REQUEST_ERROR);
  });

  test("clears the error after a successful check", async () => {
    consoleError.mockImplementation(() => {}); // Silence expected error log

    const { updateCheckError } = await setupAndCallCheckForUpdates({
      fetchMock: async () => ({ ok: false, status: 403, statusText: "Forbidden" }) as Response,
    });
    expect(updateCheckError).toBe(UpdateCheckError.REQUEST_ERROR);

    fetchSpy.mockResolvedValue({ ok: true, json: async () => [{ name: "v2.0.0" }] } as Response);
    // Use the module instance already set up above
    const { default: checkForUpdates, getUpdateCheckError } = await import("../../src/cron/checkForUpdates");
    await checkForUpdates();
    expect(getUpdateCheckError()).toBeNull();
  });

  test("sets INVALID_RESPONSE when response does not match schema", async () => {
    consoleError.mockImplementation(() => {}); // Silence expected error log

    const { updateCheckError } = await setupAndCallCheckForUpdates({
      responseMock: [{ invalid: "schema" }],
    });

    expect(updateCheckError).toBe(UpdateCheckError.INVALID_RESPONSE);
  });

  test("sets INVALID_VERSIONS when no valid semver versions found", async () => {
    consoleError.mockImplementation(() => {}); // Silence expected error log

    const { updateCheckError } = await setupAndCallCheckForUpdates({
      responseMock: [{ name: "not-semver" }, { name: "also-not-semver" }],
    });

    expect(updateCheckError).toBe(UpdateCheckError.INVALID_VERSIONS);
  });

  test("sets updateAvailable when newer version exists", async () => {
    const { updateCheckError, updateAvailable } = await setupAndCallCheckForUpdates({
      responseMock: [{ name: "v1.0.0" }, { name: "v2.0.0" }, { name: "v2.1.0" }, { name: "v3.0.0" }],
    });

    expect(updateCheckError).toBeNull();
    expect(updateAvailable).toBe("3.0.0");
  });

  test("does not set updateAvailable when current version is latest", async () => {
    const { updateCheckError, updateAvailable } = await setupAndCallCheckForUpdates({
      responseMock: [{ name: "v1.0.0" }, { name: "v1.5.0" }, { name: "v2.0.0" }],
    });

    expect(updateCheckError).toBeNull();
    expect(updateAvailable).toBeNull();
  });

  test("handles tags without v prefix", async () => {
    const { updateAvailable } = await setupAndCallCheckForUpdates({
      responseMock: [{ name: "1.0.0" }, { name: "2.5.0" }, { name: "3.0.0" }],
    });

    expect(updateAvailable).toBe("3.0.0");
  });

  test("ignores prerelease versions for stable release users", async () => {
    const { updateAvailable } = await setupAndCallCheckForUpdates({
      responseMock: [
        { name: "v2.0.0" },
        { name: "v2.1.0-alpha.1" },
        { name: "v2.1.0-beta.1" },
        { name: "v2.1.0-rc.1" },
      ],
    });

    expect(updateAvailable).toBeNull();
  });

  test("finds latest version among multiple newer versions", async () => {
    const { updateAvailable } = await setupAndCallCheckForUpdates({
      responseMock: [
        { name: "v2.0.1" },
        { name: "v2.2.0" },
        { name: "v2.1.0" },
        { name: "v3.0.0" },
        { name: "v2.5.0" },
      ],
    });

    expect(updateAvailable).toBe("3.0.0");
  });

  test("filters out invalid semver tags alongside valid ones", async () => {
    const { updateAvailable } = await setupAndCallCheckForUpdates({
      responseMock: [{ name: "latest" }, { name: "v2.5.0" }, { name: "main" }, { name: "v3.0.0" }, { name: "invalid" }],
    });

    expect(updateAvailable).toBe("3.0.0");
  });
});

describe("prerelease version handling", () => {
  test("alpha users see all newer versions including prereleases", async () => {
    const { updateAvailable } = await setupAndCallCheckForUpdates({
      packageVersion: "2.0.0-alpha.1",
      responseMock: [
        { name: "v2.0.0-alpha.2" },
        { name: "v2.0.0-beta.1" },
        { name: "v2.0.0" },
        { name: "v2.1.0-beta.1" },
        { name: "v2.2.0-alpha.1" },
      ],
    });

    expect(updateAvailable).toBe("2.2.0-alpha.1");
  });

  test("beta users see stable, rc, and beta versions but not alpha", async () => {
    const { updateAvailable } = await setupAndCallCheckForUpdates({
      packageVersion: "2.0.0-beta.1",
      responseMock: [
        { name: "v2.0.0-alpha.5" },
        { name: "v2.0.0-beta.2" },
        { name: "v2.0.0-rc.1" },
        { name: "v2.0.0" },
        { name: "v2.1.0-beta.1" },
        { name: "v2.1.0-rc.1" },
        { name: "v2.2.0-alpha.1" },
      ],
    });

    expect(updateAvailable).toBe("2.1.0-rc.1");
  });

  test("rc users see stable, rc and beta versions but not alpha", async () => {
    const { updateAvailable } = await setupAndCallCheckForUpdates({
      packageVersion: "2.0.0-rc.1",
      responseMock: [
        { name: "v2.0.0-alpha.5" },
        { name: "v2.0.0-beta.2" },
        { name: "v2.0.0-rc.2" },
        { name: "v2.0.0" },
        { name: "v2.1.0-beta.1" },
        { name: "v2.1.0-rc.1" },
        { name: "v2.2.0-alpha.1" },
      ],
    });

    expect(updateAvailable).toBe("2.1.0-rc.1");
  });
});
