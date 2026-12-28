import { createSigner, createVerifier, SignerSync, VerifierSync } from "fast-jwt";
import { FastifyRequest } from "fastify";

import type { UserID, UserSchema } from "@tietokilta/ilmomasiina-models";
import config from "../config";
import { User } from "../models/user";
import { BadSession } from "./errors";

export interface AdminTokenData {
  user: UserID;
  email: UserSchema["email"];
  /** Time of the OIDC login that started the session, as a Unix timestamp in ms. Unset for password logins. */
  oidcLoginAt?: number;
}

export default class AdminAuthSession {
  /** Session lifetime in seconds */
  static TTL = config.nodeEnv === "development" ? 365 * 24 * 60 * 60 : 60 * 60 * 3;

  /** Maximum total lifetime in seconds for sessions started via OIDC, after which access is checked again by logging in. */
  static OIDC_MAX_AGE = 60 * 60 * 12;

  private readonly sign: typeof SignerSync;
  private readonly verify: typeof VerifierSync;

  constructor(secret: string) {
    this.sign = createSigner({
      key: secret,
      expiresIn: AdminAuthSession.TTL * 1000,
    });
    this.verify = createVerifier({
      key: secret,
      maxAge: AdminAuthSession.TTL * 1000,
    });
  }

  /**
   * Creates a session token (JWT)
   *
   * @param user admin user information to be included into the token
   * @param oidcLoginAt time of the OIDC login, if the session was started by one
   */
  createSession(user: User, oidcLoginAt?: number): string {
    return this.sign({ user: user.id, email: user.email, oidcLoginAt });
  }

  /**
   * Verifies the incoming request authorization.
   * Throws a BadSession error if session is not valid.
   *
   * @param request incoming request
   */
  verifySession(request: FastifyRequest): AdminTokenData {
    const header = request.headers.authorization; // Yes, Fastify converts header names to lowercase :D

    if (!header) {
      throw new BadSession("Missing Authorization header");
    }

    const token = Array.isArray(header) ? (header[0] as string) : header;

    try {
      // Try to verify token
      const data = this.verify(token) as AdminTokenData;
      return { user: data.user, email: data.email || "", oidcLoginAt: data.oidcLoginAt };
    } catch {
      throw new BadSession("Invalid session");
    }
  }
}
