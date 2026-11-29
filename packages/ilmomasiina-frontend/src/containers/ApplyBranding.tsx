import { useEffect } from "react";

import { selectShownBranding, useSettingsStore } from "../modules/settings";
import { computeThemeColorVariables, ThemeColorName } from "../utils/themeColor";

/** Attribute marking the <link> element for a custom favicon. */
const FAVICON_ATTRIBUTE = "data-ilmo-favicon";
/** Attribute marking the <meta name="theme-color"> element we add. */
const THEME_COLOR_ATTRIBUTE = "data-ilmo-theme-color";

/** The icon <link> elements from index.html, removed from the DOM while a custom favicon is active. */
let defaultIconLinks: HTMLLinkElement[] | null = null;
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

function applyFavicon(favicon: string | null) {
  const { head } = document;
  if (defaultIconLinks === null) {
    defaultIconLinks = Array.from(head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
  }
  for (const link of head.querySelectorAll(`link[${FAVICON_ATTRIBUTE}]`)) link.remove();
  if (favicon) {
    for (const link of defaultIconLinks) link.remove();
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = favicon;
    link.setAttribute(FAVICON_ATTRIBUTE, "");
    head.appendChild(link);
  } else {
    for (const link of defaultIconLinks) {
      if (!link.isConnected) head.appendChild(link);
    }
  }
}

/** Applies the parts of the branding that live outside React: the theme colors (as CSS variables), the favicon
 * and the document title. The branding itself is loaded in index.tsx before the app is rendered.
 */
export default function ApplyBranding() {
  const branding = useSettingsStore(selectShownBranding);

  useEffect(() => {
    if (!branding) return;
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
    applyFavicon(branding.favicon);
    document.title = branding.headerTitle || defaultTitle;
  }, [branding]);

  return null;
}
