import { Type } from "typebox";

import { Nullable } from "../utils";

/** Maximum length of a data URL for the header logo (roughly 1 MiB). */
export const BRANDING_LOGO_MAX_LENGTH = 1024 * 1024;
/** Maximum length of a data URL for the favicon (roughly 256 KiB). */
export const BRANDING_FAVICON_MAX_LENGTH = 256 * 1024;

/** Pattern for a base64 image data URL. */
export const BRANDING_IMAGE_DATA_URL_PATTERN = "^data:image/(png|jpeg|gif|svg\\+xml);base64,[A-Za-z0-9+/]+=*$";

/** Pattern for a hex color code, e.g. #0a0d10. */
const hexColorPattern = "^#[0-9a-fA-F]{6}$";

/** Pattern for links: absolute http(s) URLs, mailto links or paths on the same site. */
const linkPattern = "^($|https?://|mailto:|/)";

const text = (description: string, minLength: number, maxLength: number) =>
  Type.String({
    minLength,
    maxLength,
    description,
  });

const link = (description: string) =>
  Type.String({
    pattern: linkPattern,
    maxLength: 500,
    description,
  });

/** Text settings visible to the frontend. */
export const frontendBrandingTexts = Type.Object({
  headerTitle: text("Title shown in the header.", 1, 100),
  headerTitleShort: text("Title shown in the header on small screens. Defaults to the full title.", 0, 100),
  footerGdprText: text("Text of the privacy policy link in the footer. Empty to hide.", 0, 200),
  footerGdprLink: link("URL of the privacy policy link in the footer. Empty to hide."),
  footerHomeText: text("Text of the home page link in the footer. Empty to hide.", 0, 200),
  footerHomeLink: link("URL of the home page link in the footer. Empty to hide."),
  loginPlaceholderEmail: text("Placeholder shown in email fields of the login and user forms", 0, 200),
  oidcProviderName: Type.String({
    maxLength: 100,
    description: "Name of the OIDC provider shown on the login button. Empty to use a generic name.",
    default: "",
  }),
});

/** Text settings for backend use only. */
export const backendBrandingTexts = Type.Object({
  icalCalendarName: text("Calendar name in the iCal feed", 0, 100),
  mailFooterText: text("Footer text in emails", 0, 500),
  mailFooterLink: link("Footer link in emails"),
});

const optionalColor = (description: string) =>
  Nullable(Type.String({ pattern: hexColorPattern }), {
    description: `${description} as a hex code, e.g. #0a0d10. null to use the built-in default.`,
    default: null,
  });

const optionalImage = (description: string, maxLength: number) =>
  Nullable(
    Type.String({
      pattern: BRANDING_IMAGE_DATA_URL_PATTERN,
      maxLength,
    }),
    {
      description: `${description} as a base64 image data URL.`,
      default: null,
    },
  );

/** Color settings. `null` means the built-in default compiled into the frontend. */
export const brandingColors = Type.Object({
  brandColor: optionalColor("Brand color, used for the header"),
  primaryColor: optionalColor("Primary color, used for links and primary buttons. Defaults to the brand color"),
  secondaryColor: optionalColor("Secondary color, used for secondary buttons"),
  successColor: optionalColor("Success color, used for open signups and success messages"),
  infoColor: optionalColor("Info color, used for informational messages"),
  warningColor: optionalColor("Warning color, used for warning buttons and messages"),
  dangerColor: optionalColor("Danger color, used for delete buttons, errors and closed signups"),
  subduedColor: optionalColor("Subdued text color, used for subheadings, help texts and the footer"),
  subduedBgColor: optionalColor("Subdued background color, used for the footer and boxes such as the signup box"),
});

/** Uploaded images. Users get them via separate routes, so they are not included in the public settings. */
export const brandingImages = Type.Object({
  logo: optionalImage("Header logo. null for no logo", BRANDING_LOGO_MAX_LENGTH),
  favicon: optionalImage("Favicon source image. null to use the logo", BRANDING_FAVICON_MAX_LENGTH),
  faviconDark: optionalImage(
    "Favicon source image for dark mode. null to use the light favicon",
    BRANDING_FAVICON_MAX_LENGTH,
  ),
  faviconVariant: Type.Union([Type.Literal("light"), Type.Literal("dark")], {
    description: "Which favicon variant is used for icons that can't depend on the color scheme.",
    default: "light",
  }),
});

/** Public URL of the logo. Derived from the logo by the server. */
export const logoPath = Nullable(Type.String(), {
  description: "Path of the header logo relative to the API root, versioned for caching. null for no logo.",
  default: null,
});

export const timezone = Type.String({
  minLength: 1,
  maxLength: 64,
  description: "IANA time zone used for displaying dates, e.g. Europe/Helsinki.",
});

export const defaultLanguage = Type.String({
  minLength: 1,
  maxLength: 8,
  description: "Default language for new events, emails and the user interface, e.g. fi.",
});

export const currency = Type.String({
  description: "ISO 4217 currency code used for payments. Only configurable via environment variables.",
});

export const frontendNames = Type.Array(Type.String(), {
  description: "Names of the configured frontends. Only configurable via environment variables.",
});

export const oidcEnabled = Type.Boolean({
  description: "Whether admins can log in via OIDC. Only configurable via environment variables.",
});
