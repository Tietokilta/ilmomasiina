import { z, ZodType } from "zod";

import type { BrandingSettings, SettingsUpdateBody } from "@tietokilta/ilmomasiina-models";

// Mirrors the server's JSON schema in ilmomasiina-models, with localized error messages.

const text = (minLength: number, maxLength: number) => z.string().min(minLength).max(maxLength);

const link = z
  .string()
  .max(500)
  .regex(/^($|https?:\/\/|mailto:|\/)/, { error: "adminSettings.errors.invalidLink" });

const color = z.nullable(z.string().regex(/^#[0-9a-f]{6}$/i, { error: "adminSettings.errors.invalidColor" }));

// Images are validated when the file is selected.
const image = z.nullable(z.string());

export const brandingSchema: ZodType<BrandingSettings> = z.object({
  headerTitle: text(1, 100),
  headerTitleShort: text(0, 100),
  footerGdprText: text(0, 200),
  footerGdprLink: link,
  footerHomeText: text(0, 200),
  footerHomeLink: link,
  loginPlaceholderEmail: text(0, 200),
  oidcProviderName: text(0, 100),
  icalCalendarName: text(0, 100),
  mailFooterText: text(0, 500),
  mailFooterLink: link,
  brandColor: color,
  primaryColor: color,
  secondaryColor: color,
  successColor: color,
  infoColor: color,
  warningColor: color,
  dangerColor: color,
  subduedColor: color,
  subduedBgColor: color,
  logo: image,
  favicon: image,
  faviconDark: image,
  faviconVariant: z.enum(["light", "dark"]),
});

export const settingsSchema: ZodType<SettingsUpdateBody> = z.object({
  branding: brandingSchema,
  timezone: text(1, 64),
  defaultLanguage: text(1, 8),
});
