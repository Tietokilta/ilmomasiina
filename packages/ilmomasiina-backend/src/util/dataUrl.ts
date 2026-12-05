import { createHash } from "crypto";

export interface DecodedDataUrl {
  mimeType: string;
  data: Buffer;
  /** Content hash, used as an ETag and as a version for cache busting. */
  hash: string;
}

/** Decodes a base64 data URL, as validated by the settings schemas. */
export function decodeDataUrl(dataUrl: string): DecodedDataUrl {
  const match = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new Error("Invalid data URL");
  const data = Buffer.from(match[2], "base64");
  return {
    mimeType: match[1],
    data,
    hash: createHash("sha256").update(data).digest("base64url").slice(0, 16),
  };
}

/** Decodes a data URL, or returns null for null. */
export const decodeOptionalDataUrl = (dataUrl: string | null) => (dataUrl ? decodeDataUrl(dataUrl) : null);
