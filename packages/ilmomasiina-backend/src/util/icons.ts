import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { readFile } from "fs/promises";
import { Static, Type } from "typebox";

import type { BrandingSettings } from "@tietokilta/ilmomasiina-models";
import { InvalidImage } from "./settingsErrors";

/** Default header color. Must match `$brand` in the frontend's `styles/_definitions.scss`. */
const DEFAULT_BRAND_COLOR = "#0a0d10";

const generatedIcon = Type.Union([Type.String(), Type.Null()], { default: null });

/** Icons generated from the favicons or logo, as data URLs. */
export const generatedIcons = Type.Object(
  { ico: generatedIcon, light: generatedIcon, dark: generatedIcon, appleTouch: generatedIcon },
  { default: {} },
);

/** Icons generated from the favicons or logo, as data URLs. */
export type GeneratedIcons = Static<typeof generatedIcons>;

let wasmReady: Promise<void> | null = null;

/** Loads the resvg WebAssembly module on first use. */
function loadResvg() {
  wasmReady ??= readFile(require.resolve("@resvg/resvg-wasm/index_bg.wasm")).then((wasm) => initWasm(wasm));
  return wasmReady;
}

type RenderOptions = {
  /** Fraction of the size left empty on each side. */
  padding?: number;
  /** Background color, or transparent if unset. */
  background?: string;
};

/** Renders an image centered in a square, scaled to fit.
 *
 * The image is embedded in an SVG, so that resvg handles both SVG and raster images, and scales images
 * by their viewBox or intrinsic size. The data URL is safe to embed, as the settings schema restricts it to base64.
 *
 * resvg doesn't load external resources, but complex SVGs (e.g. long filter chains) can block the event loop for a
 * long time. This is accepted, as only admins can upload images.
 */
function renderImage(dataUrl: string, size: number, { padding = 0, background }: RenderOptions) {
  const offset = size * padding;
  const inner = size - 2 * offset;
  const rect = background ? `<rect width="100%" height="100%" fill="${background}"/>` : "";
  const image = `<image href="${dataUrl}" x="${offset}" y="${offset}" width="${inner}" height="${inner}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${rect}${image}</svg>`;
  return new Resvg(svg).render();
}

/** Renders an image centered in a square PNG, scaled to fit. */
function renderSquare(dataUrl: string, size: number, options: RenderOptions = {}) {
  return Buffer.from(renderImage(dataUrl, size, options).asPng());
}

/** Checks that an image renders to something visible. resvg silently skips images it can't decode, and SVG text
 * doesn't render without fonts.
 */
function assertRenderable(dataUrl: string, name: string) {
  const { pixels } = renderImage(dataUrl, 32, {});
  // Pixels are RGBA, so check every fourth byte for alpha.
  if (!pixels.some((value, index) => index % 4 === 3 && value > 0)) {
    throw new InvalidImage(`The ${name} could not be rendered`);
  }
}

const toDataUrl = (mimeType: string, data: Buffer) => `data:${mimeType};base64,${data.toString("base64")}`;

/** Builds an ICO file containing the given square PNG images. */
function buildIco(images: { size: number; png: Buffer }[]) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2); // Type: icon
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + 16 * index;
    header.writeUInt8(size % 256, entry); // 0 means 256
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4); // Color planes
    header.writeUInt16LE(32, entry + 6); // Bits per pixel
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

/** Generates a favicon.ico file from the main favicon. */
function buildFaviconIco(main: string) {
  const pngs = [16, 32].map((size) => ({ size, png: renderSquare(main, size) }));
  return buildIco(pngs);
}

/** Generates the icons served by the backend. Favicons are generated from the favicons, or the logo if no favicon
 * is set. The home screen icon is always the logo on the header background, as that is how the logo is designed
 * to be shown. Throws if an image can't be rendered.
 */
export default async function generateIcons(branding: BrandingSettings): Promise<GeneratedIcons> {
  const light = branding.favicon ?? branding.logo;
  const dark = branding.faviconDark ?? light;
  const main = branding.faviconVariant === "dark" ? dark : light;
  if (!light && !dark) return { ico: null, light: null, dark: null, appleTouch: null };

  await loadResvg();
  if (branding.logo) assertRenderable(branding.logo, "logo");
  if (branding.favicon) assertRenderable(branding.favicon, "favicon");
  if (branding.faviconDark) assertRenderable(branding.faviconDark, "dark mode favicon");

  return {
    ico: main && toDataUrl("image/x-icon", buildFaviconIco(main)),
    light: light && toDataUrl("image/png", renderSquare(light, 32)),
    // The image route falls back to the light favicon.
    dark: dark && dark !== light ? toDataUrl("image/png", renderSquare(dark, 32)) : null,
    // iOS fills transparency with black, so use an opaque background.
    appleTouch:
      branding.logo &&
      toDataUrl(
        "image/png",
        renderSquare(branding.logo, 180, { padding: 0.1, background: branding.brandColor ?? DEFAULT_BRAND_COLOR }),
      ),
  };
}
