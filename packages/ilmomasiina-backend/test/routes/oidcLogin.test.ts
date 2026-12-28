import { faker } from "@faker-js/faker";
import { createSigner } from "fast-jwt";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";

import { AdminLoginResponse, AuditEvent, ErrorCode, FrontendSettings } from "@tietokilta/ilmomasiina-models";
import AdminAuthSession from "../../src/authentication/adminAuthSession";
import config from "../../src/config";
import { AuditLog } from "../../src/models/auditlog";
import { User } from "../../src/models/user";
import { TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD } from "../testData";
import { handleTestResponse } from "./api";

const BASE = "/api/users/oidc";
const GROUP = "hallinto";

/** Claims returned by the fake provider for the next login. */
let nextClaims: Record<string, unknown> = {};
/** Body of the latest token request received by the fake provider. */
let tokenRequest: URLSearchParams | undefined;
/** Authorization header of the latest token request received by the fake provider. */
let tokenAuthorization: string | undefined;
/** Additional discovery metadata returned by the fake provider. */
let metadata: Record<string, unknown> = {};
/** Response of the fake provider's userinfo endpoint. */
let userInfo: Record<string, unknown> = {};
let issuer: string;

/** Minimal OIDC provider supporting discovery and the token endpoint. */
const provider = createServer((req, res) => {
  void (async () => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/.well-known/openid-configuration") {
      res.end(
        JSON.stringify({
          issuer,
          authorization_endpoint: `${issuer}/oidc/authorize`,
          token_endpoint: `${issuer}/oidc/token`,
          jwks_uri: `${issuer}/oidc/jwks`,
          ...metadata,
        }),
      );
    } else if (req.url === "/oidc/userinfo") {
      res.end(JSON.stringify(userInfo));
    } else {
      tokenRequest = new URLSearchParams(await text(req));
      tokenAuthorization = req.headers.authorization;
      const idToken = createSigner({ key: "unused", algorithm: "HS256", expiresIn: 60_000 })({
        iss: issuer,
        aud: "client-id",
        ...nextClaims,
      });
      // The library doesn't check the signature of tokens fetched directly from the provider, only the algorithm.
      const header = Buffer.from(JSON.stringify({ alg: "RS256" })).toString("base64url");
      res.end(
        JSON.stringify({
          access_token: "access-token",
          token_type: "Bearer",
          id_token: [header, ...idToken.split(".").slice(1)].join("."),
        }),
      );
    }
  })();
});

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    provider.listen(0, "127.0.0.1", resolve);
  });
  issuer = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
});
afterAll(() => {
  provider.closeAllConnections();
  provider.close();
});

const originalConfig = { ...config };
const setConfig = (values: Partial<Record<keyof typeof config, unknown>>) => Object.assign(config, values);

beforeEach(() => {
  metadata = { scopes_supported: ["openid", "email", "groups"] };
  userInfo = {};
  setConfig({
    oidcIssuer: issuer,
    oidcClientId: "client-id",
    oidcClientSecret: "client-secret",
    oidcRequiredGroups: ["other", GROUP],
  });
});

afterEach(() => {
  setConfig(originalConfig);
});

const testIdentity = (overrides: Record<string, unknown> = {}) => ({
  sub: faker.string.uuid(),
  email: faker.internet.email(),
  email_verified: true,
  groups: [GROUP],
  ...overrides,
});

const getCookie = (response: { cookies: { name: string; value: string }[] }, name: string) =>
  response.cookies.find((cookie) => cookie.name === name);

async function startLogin() {
  const response = await server.inject({ method: "GET", url: `${BASE}/login` });
  expect(response.statusCode).toBe(303);
  return { url: new URL(response.headers.location!), cookie: getCookie(response, "ilmo_oidc_state")! };
}

async function callback(query: Record<string, string>, stateCookie?: string) {
  const response = await server.inject({
    method: "GET",
    url: `${BASE}/callback`,
    query,
    cookies: stateCookie ? { ilmo_oidc_state: stateCookie } : {},
  });
  expect(response.statusCode).toBe(303);
  const location = new URL(response.headers.location!);
  expect(location.pathname).toBe("/login");
  return { params: Object.fromEntries(location.searchParams), session: getCookie(response, "ilmo_oidc_session") };
}

/** Runs the login up to the redirect back to the login page, with the provider returning the given claims. */
async function loginWithClaims(claims: Record<string, unknown>) {
  const { url, cookie } = await startLogin();
  nextClaims = { nonce: url.searchParams.get("nonce"), ...claims };
  return callback({ code: "code", state: url.searchParams.get("state")! }, cookie.value);
}

async function fetchSession(sessionCookie?: string) {
  const response = await server.inject({
    method: "POST",
    url: `${BASE}/session`,
    cookies: sessionCookie ? { ilmo_oidc_session: sessionCookie } : {},
  });
  return handleTestResponse<AdminLoginResponse>(response);
}

const renew = async (token: string) =>
  handleTestResponse<AdminLoginResponse>(
    await server.inject({ method: "POST", url: "/api/authentication/renew", headers: { authorization: token } }),
  );

async function expectDenied(claims: Record<string, unknown>, code = ErrorCode.OIDC_ACCESS_DENIED) {
  const { params, session } = await loginWithClaims(claims);
  expect(params).toEqual({ error: code });
  expect(session).toBeUndefined();
}

describe("starting OIDC login", () => {
  test("redirects to the provider with PKCE, state and nonce", async () => {
    const { url, cookie } = await startLogin();
    expect(url.origin + url.pathname).toBe(`${issuer}/oidc/authorize`);
    const params = Object.fromEntries(url.searchParams);
    expect(params).toMatchObject({
      client_id: "client-id",
      redirect_uri: "http://localhost:3000/api/users/oidc/callback",
      response_type: "code",
      scope: "openid email groups",
      code_challenge_method: "S256",
    });
    expect(params.code_challenge).toBeTruthy();
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: BASE });
    expect(JSON.parse(cookie.value)).toMatchObject({ state: params.state, nonce: params.nonce });
  });

  test("does not request groups when none are required", async () => {
    setConfig({ oidcRequiredGroups: [] });
    const { url } = await startLogin();
    expect(url.searchParams.get("scope")).toBe("openid email");
  });

  test("does not request groups when the provider does not support the scope", async () => {
    metadata = { scopes_supported: ["openid", "email"] };
    const { url } = await startLogin();
    expect(url.searchParams.get("scope")).toBe("openid email");
  });

  test("requests groups when the provider does not list its scopes", async () => {
    metadata = {};
    const { url } = await startLogin();
    expect(url.searchParams.get("scope")).toBe("openid email groups");
  });

  test("returns to the login page when the provider is unavailable", async () => {
    setConfig({ oidcIssuer: `${issuer}/wrong` });
    const response = await server.inject({ method: "GET", url: `${BASE}/login` });
    expect(response.headers.location).toBe("http://localhost:3000/login?error=OidcLoginFailed");
  });

  test.each([
    ["GET", "login"],
    ["GET", "callback"],
    ["POST", "session"],
  ] as const)("is not available when disabled (%s %s)", async (method, route) => {
    setConfig({ oidcIssuer: null });
    const response = await server.inject({ method, url: `${BASE}/${route}` });
    expect(response.statusCode).toBe(404);
  });

  test("is advertised in settings only when enabled", async () => {
    const fetchEnabled = async () =>
      (await server.inject({ method: "GET", url: "/api/settings" })).json<FrontendSettings>().oidcEnabled;
    expect(await fetchEnabled()).toBe(true);
    setConfig({ oidcIssuer: null });
    expect(await fetchEnabled()).toBe(false);
  });
});

describe("OIDC callback", () => {
  test("creates a user in a required group and logs them in", async () => {
    const claims = testIdentity();
    const { params, session } = await loginWithClaims(claims);
    expect(params).toEqual({ oidc: "success" });
    expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax", path: BASE });

    const user = await User.findOne({ where: { oidcSubject: claims.sub } });
    expect(user).toMatchObject({ email: claims.email, password: null, oidcIssuer: issuer });
    expect(await AuditLog.count({ where: { action: AuditEvent.CREATE_USER } })).toBe(1);

    const [{ accessToken }] = await fetchSession(session!.value);
    const response = await server.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { authorization: accessToken },
    });
    expect(response.statusCode).toBe(200);
  });

  test("denies users outside the required groups, including existing ones", async () => {
    await expectDenied(testIdentity({ groups: ["wrong"] }));
    await expectDenied(testIdentity({ groups: undefined }));
    await expectDenied(testIdentity({ email: TEST_ADMIN_EMAIL, groups: [] }));
    await adminUser.update({ oidcIssuer: issuer, oidcSubject: "subject" });
    await expectDenied(testIdentity({ sub: "subject", groups: [] }));
    expect(await User.count()).toBe(1);
  });

  test("accepts a single group returned as a string", async () => {
    await expectDenied(testIdentity({ groups: "wrong" }));
    expect((await loginWithClaims(testIdentity({ groups: GROUP }))).params).toEqual({ oidc: "success" });
  });

  test("allows everyone when no group is required", async () => {
    setConfig({ oidcRequiredGroups: [] });
    expect((await loginWithClaims(testIdentity({ groups: undefined }))).params).toEqual({ oidc: "success" });
    expect(await User.count()).toBe(2);
  });

  test("enforces required groups when the provider does not advertise them", async () => {
    metadata = { scopes_supported: ["openid", "email"], claims_supported: ["sub", "email"] };
    await expectDenied(testIdentity({ groups: undefined }));
    expect(await User.count()).toBe(1);
    expect((await loginWithClaims(testIdentity())).params).toEqual({ oidc: "success" });
  });

  test("reads claims missing from the ID token from the userinfo endpoint", async () => {
    metadata.userinfo_endpoint = `${issuer}/oidc/userinfo`;
    userInfo = testIdentity();
    expect((await loginWithClaims({ sub: userInfo.sub })).params).toEqual({ oidc: "success" });
    expect(await User.findOne({ where: { oidcSubject: userInfo.sub as string } })).toMatchObject({
      email: userInfo.email,
    });

    // Group and email checks apply to these claims too.
    userInfo = testIdentity({ groups: ["wrong"] });
    await expectDenied({ sub: userInfo.sub });
    userInfo = testIdentity({ email_verified: false });
    await expectDenied({ sub: userInfo.sub }, ErrorCode.OIDC_EMAIL_NOT_VERIFIED);
  });

  test("rejects userinfo for another subject", async () => {
    metadata.userinfo_endpoint = `${issuer}/oidc/userinfo`;
    userInfo = testIdentity();
    await expectDenied({ sub: "someone-else" }, ErrorCode.OIDC_LOGIN_FAILED);
    expect(await User.count()).toBe(1);
  });

  test("links an existing user by email, ignoring case", async () => {
    const claims = testIdentity({ email: TEST_ADMIN_EMAIL.toUpperCase() });
    expect((await loginWithClaims(claims)).params).toEqual({ oidc: "success" });
    await adminUser.reload();
    expect(adminUser).toMatchObject({ email: TEST_ADMIN_EMAIL, oidcSubject: claims.sub });
    expect(adminUser.password).toBeTruthy();
    expect(await User.count()).toBe(1);
    expect(await AuditLog.count({ where: { action: AuditEvent.LINK_USER_OIDC } })).toBe(1);
  });

  test("updates the email of a linked user when it changes", async () => {
    const claims = testIdentity({ email: "old@example.com" });
    await loginWithClaims(claims);
    const { params } = await loginWithClaims({ ...claims, email: "new@example.com" });
    expect(params).toEqual({ oidc: "success" });
    expect(await User.count()).toBe(2);
    const user = await User.findOne({ where: { oidcSubject: claims.sub } });
    expect(user!.email).toBe("new@example.com");
    const logs = await AuditLog.findAll({ where: { action: AuditEvent.CHANGE_USER_EMAIL } });
    expect(logs.map((log) => JSON.parse(log.extra) as object)).toEqual([
      { id: user!.id, email: "new@example.com", oldEmail: "old@example.com" },
    ]);
  });

  test.each([
    ["unverified", { email: "new@example.com", email_verified: false }],
    ["used by another user", { email: TEST_ADMIN_EMAIL.toUpperCase() }],
    ["only different by case", { email: "OLD@example.com" }],
  ])("keeps the email of a linked user when the new one is %s", async (_, changes) => {
    const claims = testIdentity({ email: "old@example.com" });
    await loginWithClaims(claims);
    expect((await loginWithClaims({ ...claims, ...changes })).params).toEqual({ oidc: "success" });
    expect(await User.findOne({ where: { oidcSubject: claims.sub } })).toMatchObject({ email: "old@example.com" });
    expect(await AuditLog.count({ where: { action: AuditEvent.CHANGE_USER_EMAIL } })).toBe(0);
  });

  test("does not confuse identities from different issuers", async () => {
    await adminUser.update({ oidcIssuer: "https://old.example.com", oidcSubject: "subject" });
    const claims = testIdentity({ sub: "subject" });
    expect((await loginWithClaims(claims)).params).toEqual({ oidc: "success" });
    expect(await User.findOne({ where: { oidcIssuer: issuer } })).toMatchObject({ email: claims.email });
    expect(await User.count()).toBe(2);
  });

  test("relinks a user by email after the issuer changes", async () => {
    await adminUser.update({ oidcIssuer: "https://old.example.com", oidcSubject: "old" });
    const claims = testIdentity({ email: TEST_ADMIN_EMAIL });
    expect((await loginWithClaims(claims)).params).toEqual({ oidc: "success" });
    await adminUser.reload();
    expect(adminUser).toMatchObject({ oidcIssuer: issuer, oidcSubject: claims.sub });
    expect(await User.count()).toBe(1);
  });

  test("rejects unverified emails and conflicting identities", async () => {
    await expectDenied(
      testIdentity({ email: TEST_ADMIN_EMAIL, email_verified: false }),
      ErrorCode.OIDC_EMAIL_NOT_VERIFIED,
    );
    await adminUser.update({ oidcIssuer: issuer, oidcSubject: "someone-else" });
    await expectDenied(testIdentity({ email: TEST_ADMIN_EMAIL }), ErrorCode.OIDC_ALREADY_LINKED);
    await adminUser.reload();
    expect(adminUser.oidcSubject).toBe("someone-else");
  });

  test("sends the PKCE verifier matching the challenge", async () => {
    const { url, cookie } = await startLogin();
    nextClaims = { nonce: url.searchParams.get("nonce"), ...testIdentity() };
    await callback({ code: "the-code", state: url.searchParams.get("state")! }, cookie.value);
    expect(tokenRequest!.get("code")).toBe("the-code");
    const verifier = tokenRequest!.get("code_verifier")!;
    expect(createHash("sha256").update(verifier).digest("base64url")).toBe(url.searchParams.get("code_challenge"));
  });

  test("rejects ID tokens with a wrong nonce, audience or issuer", async () => {
    await expectDenied(testIdentity({ nonce: "wrong" }), ErrorCode.OIDC_LOGIN_FAILED);
    await expectDenied(testIdentity({ aud: "wrong" }), ErrorCode.OIDC_LOGIN_FAILED);
    await expectDenied(testIdentity({ iss: "https://wrong.example.com" }), ErrorCode.OIDC_LOGIN_FAILED);
    expect(await User.count()).toBe(1);
  });

  test("sends the client secret using a method supported by the provider", async () => {
    await loginWithClaims(testIdentity());
    expect(tokenAuthorization).toMatch(/^Basic /);
    expect(tokenRequest!.has("client_secret")).toBe(false);

    metadata.token_endpoint_auth_methods_supported = ["client_secret_basic", "client_secret_post"];
    await loginWithClaims(testIdentity());
    expect(tokenAuthorization).toBeUndefined();
    expect(tokenRequest!.get("client_secret")).toBe("client-secret");
  });

  test("reports access denied by the provider", async () => {
    const { url, cookie } = await startLogin();
    const { params } = await callback({ error: "access_denied", state: url.searchParams.get("state")! }, cookie.value);
    expect(params).toEqual({ error: ErrorCode.OIDC_ACCESS_DENIED });
  });

  test("rejects missing, malformed and mismatched state", async () => {
    const { url, cookie } = await startLogin();
    const query = { code: "code", state: url.searchParams.get("state")! };
    const failed = { error: ErrorCode.OIDC_LOGIN_FAILED };
    expect((await callback(query)).params).toEqual(failed);
    expect((await callback(query, "garbage")).params).toEqual(failed);
    expect((await callback(query, "{}")).params).toEqual(failed);
    expect((await callback({ ...query, state: "wrong" }, cookie.value)).params).toEqual(failed);
    // Errors from the provider are not trusted without a valid state either.
    expect((await callback({ error: "access_denied", state: "wrong" }, cookie.value)).params).toEqual(failed);
  });
});

describe("OIDC sessions", () => {
  test("cannot be fetched without the cookie", async () => {
    expect(await fetchSession()).toBeApiError(401, ErrorCode.OIDC_LOGIN_FAILED);
  });

  test("can be renewed only up to the maximum age", async () => {
    const lastRenewal = (AdminAuthSession.OIDC_MAX_AGE - AdminAuthSession.TTL) * 1000;
    const loginAt = Date.now() - lastRenewal + 60_000;

    const [renewed, response] = await renew(server.adminSession.createSession(adminUser, loginAt));
    expect(response.statusCode).toBe(200);
    // The original login time must carry over to the new token.
    const payload = JSON.parse(Buffer.from(renewed.accessToken.split(".")[1], "base64url").toString()) as object;
    expect(payload).toMatchObject({ oidcLoginAt: loginAt });

    const expired = server.adminSession.createSession(adminUser, loginAt - 120_000);
    expect(await renew(expired)).toBeApiError(401, ErrorCode.BAD_SESSION);
  });

  test("do not affect password sessions", async () => {
    const [, response] = await renew(adminToken);
    expect(response.statusCode).toBe(200);
  });
});

describe("password login", () => {
  const login = async (email: string, password: string) =>
    handleTestResponse<AdminLoginResponse>(
      await server.inject({ method: "POST", url: "/api/authentication", body: { email, password } }),
    );

  test("works for users with a password only", async () => {
    const [, response] = await login(TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);
    expect(response.statusCode).toBe(200);

    const user = await User.create({ email: faker.internet.email(), oidcSubject: "subject" });
    expect(await login(user.email, TEST_ADMIN_PASSWORD)).toBeApiError(401);
  });

  test("cannot be enabled by a user without a password", async () => {
    const user = await User.create({ email: faker.internet.email(), oidcSubject: "subject" });
    const response = await server.inject({
      method: "POST",
      url: "/api/admin/users/self/changepassword",
      headers: { authorization: server.adminSession.createSession(user, Date.now()) },
      body: { oldPassword: "anything", newPassword: "long-enough-password" },
    });
    expect(handleTestResponse(response)).toBeApiError(403, ErrorCode.NO_PASSWORD);
  });
});

describe("initial setup", () => {
  test("does not allow linking an OIDC identity", async () => {
    await User.truncate({ cascade: true, force: true });
    const email = faker.internet.email();
    const response = await server.inject({
      method: "POST",
      url: "/api/users",
      body: { email, password: "long-enough-password", oidcIssuer: issuer, oidcSubject: "subject" },
    });
    expect(response.statusCode).toBe(201);
    expect(await User.findOne({ where: { email } })).toMatchObject({ oidcIssuer: null, oidcSubject: null });
  });
});
