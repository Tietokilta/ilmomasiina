import type { CookieSerializeOptions } from "@fastify/cookie";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { NotFound } from "http-errors";
import { col, fn, Transaction, where } from "sequelize";

import { AdminLoginResponse, AuditEvent, ErrorCode } from "@tietokilta/ilmomasiina-models";
import { OidcAccessDenied, OidcLoginFailed } from "../../authentication/errors";
import {
  beginOidcLogin,
  finishOidcLogin,
  isProviderAccessDenied,
  oidcBaseUrl,
  OidcIdentity,
  OidcLoginState,
} from "../../authentication/oidc";
import config from "../../config";
import { getSequelize } from "../../models";
import { User } from "../../models/user";
import { createUser } from "../admin/users/inviteUser";

/** Holds the login state while the user is at the provider. */
const STATE_COOKIE = "ilmo_oidc_state";
/** Passes the session token to the frontend, as putting it in the URL could leak it. */
const SESSION_COOKIE = "ilmo_oidc_session";

const cookieOptions: CookieSerializeOptions = {
  path: new URL(oidcBaseUrl).pathname,
  httpOnly: true,
  // Strict would prevent the cookies from being sent when returning from the provider.
  sameSite: "lax",
  secure: oidcBaseUrl.startsWith("https:"),
};

function loginPageUrl(params: Record<string, string>) {
  return `${config.baseUrl.replace(/\/$/, "")}/login?${new URLSearchParams(params).toString()}`;
}

function redirectWithError(request: FastifyRequest, reply: FastifyReply, err: unknown) {
  let error = ErrorCode.OIDC_LOGIN_FAILED;
  if (err instanceof OidcAccessDenied || isProviderAccessDenied(err)) {
    error = ErrorCode.OIDC_ACCESS_DENIED;
    request.log.info(err, "OIDC login denied");
  } else if (err instanceof OidcLoginFailed) {
    error = err.code;
    request.log.info(err, "OIDC login rejected");
  } else {
    request.log.error(err, "OIDC login failed");
  }
  return reply.redirect(loginPageUrl({ error }), 303);
}

/** Finds users by email. Existing addresses may only differ by case. */
function findUsersByEmail(email: string, transaction: Transaction) {
  return User.findAll({ where: where(fn("lower", col("email")), email.toLowerCase()), transaction });
}

/** Updates the user's email if it has changed at the provider, so that password resets aren't sent to an old address. */
async function updateEmail(user: User, email: string, request: FastifyRequest, transaction: Transaction) {
  const oldEmail = user.email;
  if (email.toLowerCase() === oldEmail.toLowerCase()) return;

  if ((await findUsersByEmail(email, transaction)).length) {
    // Don't lock the user out, as they can't resolve the conflict themselves.
    request.log.warn(
      { userId: user.id },
      "Email changed at the OIDC provider, but the new one belongs to another user",
    );
    return;
  }
  await user.update({ email }, { transaction });
  await request.logEvent(AuditEvent.CHANGE_USER_EMAIL, { extra: { id: user.id, email, oldEmail } }, transaction);
}

/** Finds, links or creates the user for an OIDC identity. Throws if they aren't allowed to log in. */
async function findOrCreateUser(
  { issuer, subject, email, groups }: OidcIdentity,
  request: FastifyRequest,
  transaction: Transaction,
): Promise<User> {
  if (config.oidcRequiredGroups.length && !config.oidcRequiredGroups.some((group) => groups.includes(group))) {
    throw new OidcAccessDenied("User is not in a required group");
  }

  const knownUser = await User.findOne({ where: { oidcIssuer: issuer, oidcSubject: subject }, transaction });
  if (knownUser) {
    if (email) await updateEmail(knownUser, email, request, transaction);
    return knownUser;
  }

  // Never trust an unverified address, as it could be used to take over an existing user.
  if (!email) {
    throw new OidcLoginFailed(
      "OIDC provider did not return a verified email address",
      ErrorCode.OIDC_EMAIL_NOT_VERIFIED,
    );
  }

  // Prefer an exact match.
  const matches = await findUsersByEmail(email, transaction);
  const existing = matches.find((user) => user.email === email) ?? matches.at(0);
  if (existing) {
    // Identities from a previously configured provider can be replaced.
    if (existing.oidcIssuer === issuer) {
      throw new OidcLoginFailed("User is already linked to another OIDC identity", ErrorCode.OIDC_ALREADY_LINKED);
    }
    await existing.update({ oidcIssuer: issuer, oidcSubject: subject }, { transaction });
    await request.logEvent(
      AuditEvent.LINK_USER_OIDC,
      { extra: { id: existing.id, email: existing.email } },
      transaction,
    );
    return existing;
  }

  return createUser({ email, oidcIssuer: issuer, oidcSubject: subject }, request.logEvent, transaction);
}

export async function requireOidcEnabled() {
  if (!config.oidcIssuer) throw new NotFound("OIDC login is not enabled");
}

/** Redirects the user to the OIDC provider. */
export async function startOidcLogin(request: FastifyRequest, reply: FastifyReply) {
  try {
    const { url, loginState } = await beginOidcLogin();
    reply.setCookie(STATE_COOKIE, JSON.stringify(loginState), { ...cookieOptions, maxAge: 10 * 60 });
    return await reply.redirect(url.href, 303);
  } catch (err) {
    return redirectWithError(request, reply, err);
  }
}

/** Handles the user returning from the OIDC provider, then redirects to the login page. */
export async function handleOidcCallback(this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  reply.clearCookie(STATE_COOKIE, cookieOptions);
  try {
    const stateCookie = request.cookies[STATE_COOKIE];
    if (!stateCookie) throw new OidcLoginFailed("Missing or expired login state");
    const loginState = JSON.parse(stateCookie) as OidcLoginState;
    // Undefined values would disable the corresponding checks.
    if (!loginState.state || !loginState.nonce || !loginState.codeVerifier) {
      throw new OidcLoginFailed("Invalid login state");
    }

    const identity = await finishOidcLogin(new URL(request.url, oidcBaseUrl).search, loginState);
    const user = await getSequelize().transaction((transaction) => findOrCreateUser(identity, request, transaction));
    // A user now exists, so stop raising errors on requests to event list
    this.initialSetupDone = true;

    reply.setCookie(SESSION_COOKIE, this.adminSession.createSession(user, Date.now()), {
      ...cookieOptions,
      maxAge: 60,
    });
    return await reply.redirect(loginPageUrl({ oidc: "success" }), 303);
  } catch (err) {
    return redirectWithError(request, reply, err);
  }
}

/** Hands the session token created by the callback over to the frontend. */
export async function createOidcSession(request: FastifyRequest, reply: FastifyReply): Promise<AdminLoginResponse> {
  const accessToken = request.cookies[SESSION_COOKIE];
  if (!accessToken) throw new OidcLoginFailed("Missing or expired OIDC session");
  reply.clearCookie(SESSION_COOKIE, cookieOptions);
  reply.status(200);
  return { accessToken };
}
