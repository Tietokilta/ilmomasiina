import { useEffect } from "react";

import type { BrandingSettings } from "@tietokilta/ilmomasiina-models";
import { useBranding, useSettingsStore } from "../modules/settings";
import { computeThemeColorVariables, ThemeColorName } from "../utils/themeColor";

/** Attribute marking the <meta name="theme-color"> element we add. */
const THEME_COLOR_ATTRIBUTE = "data-ilmo-theme-color";

const appliedColorVariables: Record<ThemeColorName, string[]> = {
  "primary": [],
  "brand": [],
  "secondary": [],
  "success": [],
  "info": [],
  "warning": [],
  "danger": [],
  "subdued": [],
  "subdued-bg": [],
};
const defaultTitle = document.title;

/** Applies a theme color by overriding its CSS variables on <html>, or removes the overrides if `color` is
 * null, returning to the compiled defaults declared in `styles/_branding.scss`.
 */
function applyThemeColor(name: ThemeColorName, color: string | null) {
  const root = document.documentElement;
  const variables = color ? computeThemeColorVariables(name, color) : null;
  for (const variable of appliedColorVariables[name]) root.style.removeProperty(variable);
  appliedColorVariables[name] = [];
  if (variables) {
    for (const [variable, value] of Object.entries(variables)) root.style.setProperty(variable, value);
    appliedColorVariables[name] = Object.keys(variables);
  }
}

/** Sets the browser UI color (e.g. mobile address bar) to the brand color, or removes it. */
function applyThemeColorMeta(brandColor: string | null) {
  const { head } = document;
  for (const meta of head.querySelectorAll(`meta[${THEME_COLOR_ATTRIBUTE}]`)) meta.remove();
  if (brandColor) {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = brandColor;
    meta.setAttribute(THEME_COLOR_ATTRIBUTE, "");
    head.appendChild(meta);
  }
}

/** Points the favicon links from index.html at the unsaved images while previewing, and back when done.
 * The links are left alone if there is nothing to preview, which keeps showing the saved favicon.
 */
function applyFaviconPreview(preview: BrandingSettings | null) {
  const light = preview && (preview.favicon ?? preview.logo);
  const dark = preview && (preview.faviconDark ?? light);
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
    link.dataset.ilmoSavedHref ??= link.href;
    link.href = (link.matches("[media*=dark]") ? dark : light) ?? link.dataset.ilmoSavedHref;
  }
}

/** Applies the parts of the branding that live outside React: the theme colors (as CSS variables), the document
 * title and favicon previews. Saved favicons are linked in index.html. The branding itself is loaded in index.tsx
 * before the app is rendered.
 */
export default function ApplyBranding() {
  const branding = useBranding();
  const preview = useSettingsStore((state) => state.preview);

  useEffect(() => {
    applyThemeColor("brand", branding.brandColor);
    applyThemeColor("primary", branding.primaryColor ?? branding.brandColor);
    applyThemeColor("secondary", branding.secondaryColor);
    applyThemeColor("success", branding.successColor);
    applyThemeColor("info", branding.infoColor);
    applyThemeColor("warning", branding.warningColor);
    applyThemeColor("danger", branding.dangerColor);
    applyThemeColor("subdued", branding.subduedColor);
    applyThemeColor("subdued-bg", branding.subduedBgColor);
    applyThemeColorMeta(branding.brandColor);
    document.title = branding.headerTitle || defaultTitle;
  }, [branding]);

  useEffect(() => applyFaviconPreview(preview), [preview]);

  return null;
}
