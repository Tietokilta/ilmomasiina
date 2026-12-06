import { faker } from "@faker-js/faker";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";

import {
  AdminSettings,
  AuditEvent,
  BrandingSettings,
  FrontendBrandingSettings,
  FrontendSettings,
  SettingsUpdateBody,
} from "@tietokilta/ilmomasiina-models";
import config from "../../src/config";
import { getDb } from "../../src/db";
import { settingTable } from "../../src/db/schema";
import { sendSignupConfirmationMail } from "../../src/mail/signups";
import { createDefaultSettings, getChangedKeysIfNeverSaved, SETTINGS_KEY } from "../../src/models/setting";
import { findAuditLogs } from "../db";
import { testEvent, testSignups } from "../testData";
import { handleTestResponse } from "./api";

/** Branding settings with built-in default colors and no images. */
export const emptyBrandingSettings: BrandingSettings = {
  headerTitle: "Test Guild Signups",
  headerTitleShort: "Signups",
  footerGdprText: "Privacy",
  footerGdprLink: "https://example.com/privacy",
  footerHomeText: "Home",
  footerHomeLink: "https://example.com/",
  loginPlaceholderEmail: "admin@example.com",
  icalCalendarName: "Test Guild Events",
  mailFooterText: "Test Guild ry",
  mailFooterLink: "https://example.com/",
  brandColor: null,
  primaryColor: null,
  secondaryColor: null,
  successColor: null,
  infoColor: null,
  warningColor: null,
  dangerColor: null,
  subduedColor: null,
  subduedBgColor: null,
  logo: null,
  favicon: null,
  faviconDark: null,
  faviconVariant: "light",
};

// 1x1 red and blue PNGs
const testImage =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==";
const testImageDark =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==";

const svgDataUrl = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
const testSvg = svgDataUrl(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><rect width='10' height='10'/></svg>",
);

/** Reads the dimensions of a PNG. */
const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

const customBranding: BrandingSettings = {
  ...emptyBrandingSettings,
  brandColor: "#222222",
  primaryColor: "#123abc",
  secondaryColor: "#abc123",
  successColor: "#00aa00",
  infoColor: "#0099cc",
  warningColor: "#ffaa00",
  dangerColor: "#cc0000",
  subduedColor: "#777777",
  subduedBgColor: "#eeeeee",
  logo: testImage,
  favicon: testImage,
  faviconDark: testImageDark,
  faviconVariant: "dark",
};

/** Drops the branding fields not visible to the frontend. */
function toFrontendBranding({
  icalCalendarName,
  mailFooterText,
  mailFooterLink,
  favicon,
  faviconDark,
  faviconVariant,
  logo,
  ...branding
}: BrandingSettings): FrontendBrandingSettings {
  return branding;
}

/** Drops the settings not visible to the frontend and adds a matcher for derived values. */
function toFrontendSettings({ hasEnvVariables, saved, branding, ...settings }: AdminSettings): FrontendSettings {
  return {
    ...settings,
    branding: toFrontendBranding(branding),
    logoPath: branding.logo ? (expect.stringMatching(/^branding\/logo\?v=[\w-]+$/) as string) : null,
  };
}

/** Effective settings when nothing is customized. */
const defaultSettings: AdminSettings = {
  branding: config.defaultSettings.branding,
  timezone: config.defaultSettings.timezone,
  defaultLanguage: config.defaultSettings.defaultLanguage,
  currency: config.currency,
  frontendNames: ["default"],
  hasEnvVariables: Array.from(config.settingsEnvVariables.values()),
  saved: false,
};

/** Effective settings after saving, before customizations. */
const savedSettings: AdminSettings = { ...defaultSettings, saved: true };

/** Default values for the non-branding editable settings. */
const defaultGeneral = {
  timezone: config.defaultSettings.timezone,
  defaultLanguage: config.defaultSettings.defaultLanguage,
};

async function fetchSettings() {
  const response = await server.inject({
    method: "GET",
    url: "/api/settings",
  });
  return handleTestResponse<FrontendSettings>(response);
}

async function fetchAdminSettings(authenticated = true) {
  const response = await server.inject({
    method: "GET",
    url: "/api/admin/settings",
    headers: authenticated ? { authorization: adminToken } : {},
  });
  return handleTestResponse<AdminSettings>(response);
}

async function updateSettings(body: SettingsUpdateBody | Record<string, unknown>, authenticated = true) {
  const response = await server.inject({
    method: "PUT",
    url: "/api/admin/settings",
    body,
    headers: authenticated ? { authorization: adminToken } : {},
  });
  return handleTestResponse<AdminSettings>(response);
}

const updateBranding = (branding: Record<string, unknown>, authenticated = true) =>
  updateSettings({ branding, ...defaultGeneral }, authenticated);

/** Overwrites the stored settings without validation, to simulate values saved by other versions. */
const storeRawSettings = (value: object) =>
  getDb().update(settingTable).set({ value }).where(eq(settingTable.key, SETTINGS_KEY));

beforeEach(async () => {
  await getDb().delete(settingTable);
  await createDefaultSettings();
});

describe("GET /api/settings", () => {
  test("returns server defaults when nothing is customized", async () => {
    const [data, response] = await fetchSettings();
    expect(response.statusCode).toBe(200);
    expect(data).toEqual(toFrontendSettings(defaultSettings));
    expect(data.branding.headerTitle).toBe(config.defaultSettings.branding.headerTitle);
  });

  test("returns customized settings without backend-only branding", async () => {
    await updateSettings({
      branding: customBranding,
      timezone: "America/New_York",
      defaultLanguage: "en",
    });
    const [data, response] = await fetchSettings();
    expect(response.statusCode).toBe(200);
    expect(data).toEqual(
      toFrontendSettings({
        ...defaultSettings,
        branding: customBranding,
        timezone: "America/New_York",
        defaultLanguage: "en",
      }),
    );
  });

  test("supports conditional requests", async () => {
    const [, first] = await fetchSettings();
    const etag = first.headers.etag!;
    expect(etag).toBeTruthy();
    expect(first.headers["cache-control"]).toBe("no-cache");

    const unchanged = await server.inject({ method: "GET", url: "/api/settings", headers: { "if-none-match": etag } });
    expect(unchanged.statusCode).toBe(304);

    await updateBranding({ ...emptyBrandingSettings, headerTitle: "Changed" });
    const [data, changed] = await fetchSettings();
    expect(changed.headers.etag).not.toBe(etag);
    expect(data.branding.headerTitle).toBe("Changed");
  });

  test("keeps customized settings on restart", async () => {
    await updateSettings({ branding: customBranding, ...defaultGeneral });
    await createDefaultSettings();
    const [data] = await fetchAdminSettings();
    expect(data.branding).toEqual(customBranding);
  });

  test("drops unknown keys from stored settings", async () => {
    // Simulate settings saved by a version with keys that have since been removed.
    await storeRawSettings({ branding: { ...emptyBrandingSettings, removed: "x" }, ...defaultGeneral, removed: "x" });
    const [data] = await fetchAdminSettings();
    expect(data).toEqual({ ...defaultSettings, branding: emptyBrandingSettings });
  });

  test("tracks whether settings have been saved", async () => {
    const [initial] = await fetchAdminSettings();
    expect(initial.saved).toBe(false);
    await updateSettings({ branding: config.defaultSettings.branding, ...defaultGeneral });
    const [saved] = await fetchAdminSettings();
    expect(saved.saved).toBe(true);
    // Not reset on restart.
    await createDefaultSettings();
    const [restarted] = await fetchAdminSettings();
    expect(restarted.saved).toBe(true);
  });

  test("fills in colors and images missing from stored settings", async () => {
    // Simulate settings saved by a version before the colors and images were added.
    const { primaryColor, infoColor, logo, ...oldBranding } = customBranding;
    await storeRawSettings({ branding: oldBranding, ...defaultGeneral });
    const [data] = await fetchAdminSettings();
    expect(data.branding).toEqual({ ...customBranding, primaryColor: null, infoColor: null, logo: null });
  });
});

describe("GET /api/admin/settings", () => {
  test("requires authentication", async () => {
    expect(await fetchAdminSettings(false)).toBeApiError(401);
  });

  test("returns all settings", async () => {
    await updateBranding({ ...emptyBrandingSettings, headerTitle: "Custom" });
    const [data, response] = await fetchAdminSettings();
    expect(response.statusCode).toBe(200);
    expect(data).toEqual({ ...savedSettings, branding: { ...emptyBrandingSettings, headerTitle: "Custom" } });
  });
});

describe("PUT /api/admin/settings", () => {
  test("requires authentication", async () => {
    const result = await updateBranding(customBranding, false);
    expect(result).toBeApiError(401);
    const [data] = await fetchAdminSettings();
    expect(data).toEqual(defaultSettings);
  });

  test("creates and updates branding", async () => {
    const [created, createResponse] = await updateBranding(customBranding);
    expect(createResponse.statusCode).toBe(200);
    expect(created.branding).toEqual(customBranding);

    const updatedBranding = { ...customBranding, headerTitle: "Renamed", logo: null };
    const [updated, updateResponse] = await updateBranding(updatedBranding);
    expect(updateResponse.statusCode).toBe(200);
    expect(updated.branding).toEqual(updatedBranding);

    const [fetched] = await fetchAdminSettings();
    expect(fetched.branding).toEqual(updatedBranding);
  });

  test("updates the time zone and default language", async () => {
    const [data, response] = await updateSettings({
      branding: emptyBrandingSettings,
      timezone: "Asia/Tokyo",
      defaultLanguage: "en",
    });
    expect(response.statusCode).toBe(200);
    expect(data).toEqual({
      ...savedSettings,
      branding: emptyBrandingSettings,
      timezone: "Asia/Tokyo",
      defaultLanguage: "en",
    });
  });

  test("ignores attempts to change env-only settings", async () => {
    await updateSettings({
      branding: emptyBrandingSettings,
      ...defaultGeneral,
      currency: "USD",
      frontendNames: ["default", "other"],
    });
    const [data] = await fetchSettings();
    expect(data.currency).toBe(config.currency);
    expect(data.frontendNames).toEqual(defaultSettings.frontendNames);
  });

  test("rejects missing sections", async () => {
    expect(await updateSettings({ branding: emptyBrandingSettings })).toBeApiError(400);
    expect(await updateSettings(defaultGeneral)).toBeApiError(400);
    expect(
      await updateSettings({ branding: emptyBrandingSettings, timezone: config.defaultSettings.timezone }),
    ).toBeApiError(400);
  });

  test("rejects invalid time zones", async () => {
    const body = { branding: emptyBrandingSettings, ...defaultGeneral };
    expect(await updateSettings({ ...body, timezone: "Mars/Olympus_Mons" })).toBeApiError(400);
    expect(await updateSettings({ ...body, timezone: "" })).toBeApiError(400);
    const [data] = await fetchAdminSettings();
    expect(data.timezone).toBe(config.defaultSettings.timezone);
  });

  test("rejects unknown languages", async () => {
    const body = { branding: emptyBrandingSettings, ...defaultGeneral };
    expect(await updateSettings({ ...body, defaultLanguage: "sv" })).toBeApiError(400);
    expect(await updateSettings({ ...body, defaultLanguage: "" })).toBeApiError(400);
    const [data] = await fetchAdminSettings();
    expect(data.defaultLanguage).toBe(config.defaultSettings.defaultLanguage);
  });

  test("rejects invalid colors", async () => {
    expect(await updateBranding({ ...emptyBrandingSettings, primaryColor: "red" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, primaryColor: "#fff" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, secondaryColor: "#12345g" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, successColor: "green" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, dangerColor: "red" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, infoColor: "blue" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, warningColor: "#ff0" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, subduedColor: "gray" })).toBeApiError(400);
  });

  test("rejects invalid images", async () => {
    expect(await updateBranding({ ...emptyBrandingSettings, logo: "https://example.com/logo.png" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, logo: "data:text/html;base64,PHNjcmlwdD4=" })).toBeApiError(
      400,
    );
    expect(
      await updateBranding({ ...emptyBrandingSettings, favicon: "data:image/png;base64,not base64!" }),
    ).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, favicon: "data:image/webp;base64,AAAA" })).toBeApiError(
      400,
    );
    expect(await updateBranding({ ...emptyBrandingSettings, faviconVariant: "auto" })).toBeApiError(400);
  });

  test("rejects images that don't render", async () => {
    // Valid base64, but not a valid PNG.
    expect(await updateBranding({ ...emptyBrandingSettings, logo: "data:image/png;base64,AAAA" })).toBeApiError(400);
    // SVG text doesn't render, as the server has no fonts.
    const textOnly = svgDataUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><text>A</text></svg>");
    expect(await updateBranding({ ...emptyBrandingSettings, favicon: textOnly })).toBeApiError(400);
    const [data] = await fetchAdminSettings();
    expect(data.branding).toEqual(defaultSettings.branding);
  });

  test("rejects invalid links and empty texts", async () => {
    // eslint-disable-next-line no-script-url
    expect(await updateBranding({ ...emptyBrandingSettings, footerGdprLink: "javascript:alert(1)" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, footerHomeLink: "example.com" })).toBeApiError(400);
    expect(await updateBranding({ ...emptyBrandingSettings, headerTitle: "" })).toBeApiError(400);
  });

  test("rejects missing branding fields", async () => {
    expect(await updateBranding({ headerTitle: "Only title" })).toBeApiError(400);
  });

  test("creates an audit log entry listing changed fields", async () => {
    await updateBranding(emptyBrandingSettings);
    await updateSettings({
      branding: { ...emptyBrandingSettings, headerTitle: "Changed", primaryColor: "#000000" },
      timezone: "Asia/Tokyo",
      defaultLanguage: config.defaultSettings.defaultLanguage === "fi" ? "en" : "fi",
    });

    const logs = (await findAuditLogs()).filter((log) => log.action === AuditEvent.EDIT_SETTINGS);
    expect(logs).toHaveLength(2);
    expect(logs[1].user).toBe(adminUser.email);
    expect(JSON.parse(logs[1].extra!)).toEqual({
      changed: ["headerTitle", "primaryColor", "timezone", "defaultLanguage"],
    });
  });
});

describe("branding images", () => {
  const fetchImage = (url: string, headers: Record<string, string> = {}) =>
    server.inject({ method: "GET", url: `/api/${url}`, headers });

  test.each([
    "branding/logo",
    "branding/favicon.ico",
    "branding/favicon.png",
    "branding/favicon-dark.png",
    "branding/apple-touch-icon.png",
  ])("%s returns 404 when not set", async (url) => {
    const response = await fetchImage(url);
    expect(response.statusCode).toBe(404);
  });

  test("serve the logo at the versioned URL from the public settings", async () => {
    await updateSettings({ branding: customBranding, ...defaultGeneral });
    const [data] = await fetchSettings();
    const response = await fetchImage(data.logoPath!);
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("image/png");
    expect(response.headers["cache-control"]).toContain("immutable");
    expect(response.rawPayload).toEqual(Buffer.from(testImage.split(",")[1], "base64"));

    // Unversioned or outdated URLs must be revalidated.
    const unversioned = await fetchImage("branding/logo?v=old");
    expect(unversioned.statusCode).toBe(200);
    expect(unversioned.headers["cache-control"]).not.toContain("immutable");
  });

  test("serve icons generated from the favicons", async () => {
    await updateBranding(customBranding);
    const ico = await fetchImage("branding/favicon.ico");
    expect(ico.statusCode).toBe(200);
    expect(ico.headers["content-type"]).toBe("image/x-icon");
    // Two images, 16x16 and 32x32.
    expect([ico.rawPayload.readUInt16LE(4), ico.rawPayload[6], ico.rawPayload[22]]).toEqual([2, 16, 32]);

    const light = await fetchImage("branding/favicon.png");
    const dark = await fetchImage("branding/favicon-dark.png");
    expect(light.headers["content-type"]).toBe("image/png");
    expect(pngSize(light.rawPayload)).toEqual([32, 32]);
    expect(pngSize(dark.rawPayload)).toEqual([32, 32]);
    expect(dark.rawPayload).not.toEqual(light.rawPayload);

    const appleTouch = await fetchImage("branding/apple-touch-icon.png");
    expect(pngSize(appleTouch.rawPayload)).toEqual([180, 180]);
  });

  test("generate favicons from the logo if not set", async () => {
    await updateBranding({ ...emptyBrandingSettings, logo: testSvg });
    for (const url of ["branding/favicon.ico", "branding/favicon.png", "branding/apple-touch-icon.png"]) {
      // eslint-disable-next-line no-await-in-loop
      expect((await fetchImage(url)).statusCode).toBe(200);
    }
    // The dark favicon falls back to the light one.
    const light = await fetchImage("branding/favicon.png");
    const dark = await fetchImage("branding/favicon-dark.png");
    expect(dark.rawPayload).toEqual(light.rawPayload);
  });

  test("don't generate a home screen icon without a logo", async () => {
    await updateBranding({ ...emptyBrandingSettings, favicon: testImage });
    expect((await fetchImage("branding/favicon.png")).statusCode).toBe(200);
    expect((await fetchImage("branding/apple-touch-icon.png")).statusCode).toBe(404);
  });

  test("recompute the logo path when saving", async () => {
    // Clients can't set the derived path.
    await updateSettings({ branding: customBranding, ...defaultGeneral, logoPath: "branding/logo?v=fake" });
    const [first] = await fetchSettings();
    expect(first.logoPath).toMatch(/^branding\/logo\?v=[\w-]+$/);
    expect(first.logoPath).not.toBe("branding/logo?v=fake");

    // The version changes with the logo.
    await updateBranding({ ...customBranding, logo: testSvg });
    const [second] = await fetchSettings();
    expect(second.logoPath).toMatch(/^branding\/logo\?v=[\w-]+$/);
    expect(second.logoPath).not.toBe(first.logoPath);
    expect((await fetchImage(second.logoPath!)).headers["cache-control"]).toContain("immutable");

    await updateBranding({ ...customBranding, logo: null });
    const [third] = await fetchSettings();
    expect(third.logoPath).toBeNull();
  });

  test("support conditional requests", async () => {
    await updateBranding(customBranding);
    const first = await fetchImage("branding/favicon.ico");
    const etag = first.headers.etag!;
    expect(etag).toBeTruthy();
    const second = await fetchImage("branding/favicon.ico", { "if-none-match": etag });
    expect(second.statusCode).toBe(304);
    expect(second.payload).toBe("");
    const weak = await fetchImage("branding/favicon.ico", { "if-none-match": `"other", W/${etag}` });
    expect(weak.statusCode).toBe(304);
    const other = await fetchImage("branding/favicon.ico", { "if-none-match": '"other"' });
    expect(other.statusCode).toBe(200);
  });

  test("prevent scripts in uploaded SVGs", async () => {
    await updateBranding({ ...emptyBrandingSettings, logo: testSvg });
    const response = await fetchImage("branding/logo");
    expect(response.headers["content-type"]).toBe("image/svg+xml");
    expect(response.headers["content-security-policy"]).toContain("default-src 'none'");
  });
});

describe("settings in other features", () => {
  test("iCal feed uses the configured calendar name", async () => {
    await testEvent();
    const before = await server.inject({ method: "GET", url: "/api/ical" });
    expect(before.payload).toContain(`X-WR-CALNAME:${config.defaultSettings.branding.icalCalendarName}`);

    await updateBranding({ ...emptyBrandingSettings, icalCalendarName: "Custom Calendar" });
    const after = await server.inject({ method: "GET", url: "/api/ical" });
    expect(after.payload).toContain("X-WR-CALNAME:Custom Calendar");
  });

  test("emails use the configured title and footer", async () => {
    await updateBranding({
      ...emptyBrandingSettings,
      headerTitle: "Custom Signups",
      mailFooterText: "Custom ry",
      mailFooterLink: "https://custom.example.com/",
    });
    const response = await server.inject({
      method: "POST",
      url: "/api/admin/users",
      body: { email: "invited@example.com" },
      headers: { authorization: adminToken },
    });
    expect(response.statusCode).toBe(201);
    expect(emailSend).toHaveBeenCalledTimes(1);
    const html = emailSend.mock.calls[0][2];
    expect(html).toContain("Custom Signups");
    expect(html).toContain("Custom ry");
    expect(html).toContain('href="https://custom.example.com/"');
  });

  test("emails show dates in the configured time zone", async () => {
    // Fixed date and time zones without daylight saving time, so that the expected times never change.
    const date = new Date("2025-01-15T12:00:00Z");
    const event = await testEvent({}, { date, endDate: date });
    const [signup] = await testSignups({ event, count: 1, confirmed: true, overrides: { language: "en" } });

    await updateSettings({ branding: emptyBrandingSettings, ...defaultGeneral, timezone: "UTC" });
    await sendSignupConfirmationMail(signup, "signup", false);
    await updateSettings({ branding: emptyBrandingSettings, ...defaultGeneral, timezone: "Asia/Kolkata" });
    await sendSignupConfirmationMail(signup, "signup", false);

    expect(emailSend).toHaveBeenCalledTimes(2);
    expect(emailSend.mock.calls[0][2]).toContain("15.01.2025 12:00");
    expect(emailSend.mock.calls[1][2]).toContain("15.01.2025 17:30");
  });

  test("emails without a known language use the configured default language", async () => {
    for (const defaultLanguage of ["fi", "en"]) {
      // eslint-disable-next-line no-await-in-loop
      await updateSettings({
        branding: emptyBrandingSettings,
        timezone: config.defaultSettings.timezone,
        defaultLanguage,
      });
      // eslint-disable-next-line no-await-in-loop
      const response = await server.inject({
        method: "POST",
        url: "/api/admin/users",
        body: { email: faker.internet.email() },
        headers: { authorization: adminToken },
      });
      expect(response.statusCode).toBe(201);
    }
    expect(emailSend).toHaveBeenCalledTimes(2);
    expect(emailSend.mock.calls[0][1]).toBe("Käyttäjätunnukset Ilmomasiinaan");
    expect(emailSend.mock.calls[1][1]).toBe("User created for Ilmomasiina");
  });
});

describe("getChangedKeysIfNeverSaved", () => {
  test("returns nothing when the configuration matches the imported settings", async () => {
    expect(await getChangedKeysIfNeverSaved(config.defaultSettings)).toEqual([]);
  });

  test("returns settings changed in the configuration since importing", async () => {
    const changedConfig = {
      ...config.defaultSettings,
      branding: { ...config.defaultSettings.branding, headerTitle: "Changed" },
      timezone: "Asia/Tokyo",
    };
    expect(await getChangedKeysIfNeverSaved(changedConfig)).toEqual(["headerTitle", "timezone"]);
  });

  test("returns nothing once the settings have been saved", async () => {
    await updateBranding(customBranding);
    expect(await getChangedKeysIfNeverSaved(config.defaultSettings)).toEqual([]);
  });
});
