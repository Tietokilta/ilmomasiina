/** Utilities for applying admin-configured theme colors at runtime.
 *
 * The contrast text color follows the same rule as Bootstrap's Sass color-contrast(), so runtime colors look
 * consistent with compiled ones. Hover and focus shades are derived in CSS, see `styles/_branding.scss`.
 */
import { Colord, colord, extend } from "colord";
import a11yPlugin from "colord/plugins/a11y";
import mixPlugin from "colord/plugins/mix";

extend([a11yPlugin, mixPlugin]);

/** Checks that a string is a `#rrggbb` color, the only format accepted by the branding API. */
export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value.trim());
}

/** Body colors aren't used for buttons, so they only drive Bootstrap's body-level variables. */
const BODY_COLOR_VARIABLES = {
  "subdued": "--bs-secondary-color",
  "subdued-bg": "--bs-secondary-bg",
};
type BodyColorName = keyof typeof BODY_COLOR_VARIABLES;

/** Colors that can be customized at runtime. The header color is only used by the header, and falls back to
 * the primary color in CSS when not set. */
export type ThemeColorName =
  "primary" | "secondary" | "success" | "info" | "warning" | "danger" | "brand" | BodyColorName;

const WHITE = "#ffffff";
const BLACK = "#000000";

/** Bootstrap's minimum contrast ratio for choosing text color on a background. */
const MIN_CONTRAST_RATIO = 4.5;

/** Formats a color as `r, g, b` for use in `rgba(var(...), alpha)`. */
function toRgbList(color: Colord): string {
  const { r, g, b } = color.toRgb();
  return `${r}, ${g}, ${b}`;
}

/** Computes the CSS custom properties needed to apply a theme color at runtime.
 *
 * These are the same variables `styles/_branding.scss` declares for the compiled defaults.
 */
export function computeThemeColorVariables(name: ThemeColorName, rawHex: string): Record<string, string> | null {
  if (!isHexColor(rawHex)) return null;
  const color = colord(rawHex.trim());
  const hex = color.toHex();
  const rgb = toRgbList(color);

  // Body colors only drive their own variables, nonstandard names.
  if (name in BODY_COLOR_VARIABLES) {
    const variable = BODY_COLOR_VARIABLES[name as BodyColorName];
    return {
      [variable]: hex,
      [`${variable}-rgb`]: rgb,
    };
  }

  // Like Bootstrap's color-contrast(): prefer white text when it reaches the minimum contrast ratio.
  const whiteContrast = color.contrast(WHITE);
  const contrast = whiteContrast >= MIN_CONTRAST_RATIO || whiteContrast >= color.contrast(BLACK) ? WHITE : BLACK;

  // The brand color is only used by the header.
  if (name === "brand") return { "--ilmo-brand-color": hex, "--ilmo-brand-contrast": contrast };

  const vars: Record<string, string> = {
    // Bootstrap's theme color variables, used by utilities like .text-success, components like .alert-success,
    // and our own styles. The derived shades match Bootstrap's Sass.
    [`--bs-${name}`]: hex,
    [`--bs-${name}-rgb`]: rgb,
    [`--bs-${name}-text-emphasis`]: color.mix(BLACK, 0.6).toHex(),
    [`--bs-${name}-bg-subtle`]: color.mix(WHITE, 0.8).toHex(),
    [`--bs-${name}-border-subtle`]: color.mix(WHITE, 0.6).toHex(),
    [`--ilmo-${name}-contrast`]: contrast,
  };
  if (name === "primary") {
    const linkHover = color.mix(BLACK, 0.2);
    vars["--bs-link-color"] = hex;
    vars["--bs-link-color-rgb"] = rgb;
    vars["--bs-link-hover-color"] = linkHover.toHex();
    vars["--bs-link-hover-color-rgb"] = toRgbList(linkHover);
  }
  return vars;
}
