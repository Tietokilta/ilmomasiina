import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { HttpError, Unauthorized } from "http-errors";

import type { AdminLoginBody, AdminLoginResponse } from "@tietokilta/ilmomasiina-models";
import AdminAuthSession, { AdminTokenData } from "../../authentication/adminAuthSession";
import AdminPasswordAuth from "../../authentication/adminPasswordAuth";
import { BadSession } from "../../authentication/errors";
import { User } from "../../models/user";
import CustomError from "../../util/customError";

export async function adminLogin(
  this: FastifyInstance,
  request: FastifyRequest<{ Body: AdminLoginBody }>,
  reply: FastifyReply,
): Promise<AdminLoginResponse> {
  // Verify user
  const user = await User.findOne({
    where: { email: request.body.email },
    attributes: ["id", "password", "email"],
  });

  // Verify password
  if (!user?.password || !AdminPasswordAuth.verifyHash(request.body.password, user.password)) {
    // Mitigate user enumeration by timing: waste some time if we didn't actually verify a password
    if (!user?.password) AdminPasswordAuth.createHash("hunter2");
    throw new Unauthorized("Invalid email or password");
  }

  // Authentication success -> generate auth token
  const accessToken = this.adminSession.createSession(user);
  reply.status(200);
  return { accessToken };
}

export async function renewAdminToken(
  this: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AdminLoginResponse> {
  // Verify existing token
  const sessionData = this.adminSession.verifySession(request);

  // Verify that the user exists
  const user = await User.findByPk(sessionData.user);
  if (!user) {
    throw new Unauthorized("User no longer exists");
  }

  // Require a new login via OIDC when the renewed session would last too long
  const { oidcLoginAt } = sessionData;
  if (
    oidcLoginAt !== undefined &&
    Date.now() + AdminAuthSession.TTL * 1000 > oidcLoginAt + AdminAuthSession.OIDC_MAX_AGE * 1000
  ) {
    throw new BadSession("Session can no longer be renewed");
  }

  // Create a new one
  const accessToken = this.adminSession.createSession(user, oidcLoginAt);
  reply.status(200);
  return { accessToken };
}

/** Adds a request hook that verifies the user's session and raises a 401 error if invalid. */
export function requireAdmin(session: AdminAuthSession, fastify: FastifyInstance): void {
  fastify.addHook("onRequest", async (request: FastifyRequest, reply) => {
    try {
      // Validate session & decorate request with session data
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- the cast only drops readonly
      (request.sessionData as AdminTokenData | undefined) = session.verifySession(request);
    } catch (err) {
      // Throwing inside hook is not safe, so the errors must be converted to actual reply here
      fastify.log.error(err);
      if (err instanceof HttpError || err instanceof CustomError) {
        reply.code(err.statusCode).send(err);
      } else {
        reply.internalServerError("Session validation failed");
      }
    }
  });
}

declare module "fastify" {
  interface FastifyRequest {
    readonly sessionData?: AdminTokenData;
  }
}
