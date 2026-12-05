import { createHash } from "crypto";

/** Computes a strong ETag for some data. */
export function computeEtag(data: string | Buffer) {
  return `"${createHash("sha256").update(data).digest("base64url").slice(0, 16)}"`;
}

/** Checks an If-None-Match header against an ETag. The header may list several ETags, possibly weak. */
export function matchesEtag(header: string | undefined, etag: string) {
  return (
    !!header && header.split(",").some((value) => value.trim().replace(/^W\//, "") === etag || value.trim() === "*")
  );
}
