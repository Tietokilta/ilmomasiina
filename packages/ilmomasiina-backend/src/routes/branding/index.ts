import { FastifyReply, FastifyRequest } from "fastify";

import { DecodedImages, getStoredSettings } from "../../settings";
import type { DecodedDataUrl } from "../../util/dataUrl";

/** Checks an If-None-Match header against an ETag. The header may list several ETags, possibly weak. */
function matchesEtag(header: string | undefined, etag: string) {
  return (
    !!header && header.split(",").some((value) => value.trim().replace(/^W\//, "") === etag || value.trim() === "*")
  );
}

function sendImage(
  request: FastifyRequest<{ Querystring: { v?: string } }>,
  reply: FastifyReply,
  image: DecodedDataUrl,
) {
  const { mimeType, data, hash } = image;
  const etag = `"${hash}"`;
  // Versioned URLs can be cached forever. Others must be revalidated, as they change when settings are saved.
  reply.header(
    "Cache-Control",
    request.query.v === hash ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate",
  );
  reply.header("ETag", etag);
  // Uploaded SVGs may contain scripts. Prevent them from running if the image is opened directly.
  reply.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  reply.header("X-Content-Type-Options", "nosniff");
  if (matchesEtag(request.headers["if-none-match"], etag)) {
    reply.status(304);
    return reply.send();
  }
  reply.type(mimeType);
  return reply.send(data);
}

/** Creates a route handler that serves one of the stored images, or 404 if it is not set. */
function imageRoute(name: keyof DecodedImages) {
  return async (request: FastifyRequest<{ Querystring: { v?: string } }>, reply: FastifyReply) => {
    const { images } = await getStoredSettings();
    const image = images[name];
    if (!image) {
      reply.header("Cache-Control", "public, max-age=0, must-revalidate");
      return reply.notFound();
    }
    return sendImage(request, reply, image);
  };
}

export const sendLogo = imageRoute("logo");
export const sendFaviconIco = imageRoute("faviconIco");
export const sendFaviconLight = imageRoute("faviconLight");
export const sendFaviconDark = imageRoute("faviconDark");
export const sendAppleTouchIcon = imageRoute("appleTouchIcon");
