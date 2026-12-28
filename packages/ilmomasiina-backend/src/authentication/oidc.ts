import * as client from "openid-client";

import config from "../config";
import createCache from "../util/cache";

/** Public URL of the OIDC login routes. */
export const oidcBaseUrl = `${config.baseUrl.replace(/\/$/, "")}/api/users/oidc`;
const redirectUri = `${oidcBaseUrl}/callback`;

/** Secrets that tie the provider's response to the browser that started the login. */
export interface OidcLoginState {
  state: string;
  nonce: string;
  codeVerifier: string;
}

export interface OidcIdentity {
  issuer: string;
  /** Subject identifier, only unique within the issuer. */
  subject: string;
  /** Email address, or `null` if it is missing or not verified by the provider. */
  email: string | null;
  /** Groups the user belongs to. Empty if not returned by the provider. */
  groups: string[];
}

/** Sends the client secret in a way the provider supports. */
const authenticateClient: client.ClientAuth = (provider, ...args) => {
  // Providers that don't list their methods only need to support Basic.
  const method = provider.token_endpoint_auth_methods_supported?.includes("client_secret_post")
    ? client.ClientSecretPost
    : client.ClientSecretBasic;
  method(config.oidcClientSecret!)(provider, ...args);
};

// Discover the provider lazily, so that provider outages don't prevent startup.
const getProvider = createCache({
  maxAgeMs: 60 * 60 * 1000,
  get: async () => {
    const issuer = new URL(config.oidcIssuer!);
    return client.discovery(issuer, config.oidcClientId!, undefined, authenticateClient, {
      // The config only allows HTTP outside production.
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- deprecated only to discourage use
      execute: issuer.protocol === "http:" ? [client.allowInsecureRequests] : [],
    });
  },
});

/** Starts a login. Returns the URL to redirect the user to, and the state needed by `finishOidcLogin`. */
export async function beginOidcLogin() {
  const loginState: OidcLoginState = {
    state: client.randomState(),
    nonce: client.randomNonce(),
    codeVerifier: client.randomPKCECodeVerifier(),
  };
  const provider = await getProvider();
  // Providers may reject scopes they don't know, but aren't required to list the ones they do.
  const { scopes_supported: scopes } = provider.serverMetadata();
  const requestGroups = config.oidcRequiredGroups.length > 0 && (!scopes || scopes.includes("groups"));
  const url = client.buildAuthorizationUrl(provider, {
    redirect_uri: redirectUri,
    scope: requestGroups ? "openid email groups" : "openid email",
    state: loginState.state,
    nonce: loginState.nonce,
    code_challenge: await client.calculatePKCECodeChallenge(loginState.codeVerifier),
    code_challenge_method: "S256",
  });
  return { url, loginState };
}

function getVerifiedEmail(claims: Record<string, unknown>) {
  return typeof claims.email === "string" && claims.email_verified === true ? claims.email : null;
}

/** Validates the provider's response and exchanges it for the user's identity.
 *
 * @param search Query string of the callback request.
 */
export async function finishOidcLogin(
  search: string,
  { state, nonce, codeVerifier }: OidcLoginState,
): Promise<OidcIdentity> {
  // The request's own host can't be trusted behind a proxy, so use the configured URL.
  const callbackUrl = new URL(redirectUri);
  callbackUrl.search = search;

  const provider = await getProvider();
  const tokens = await client.authorizationCodeGrant(provider, callbackUrl, {
    expectedState: state,
    expectedNonce: nonce,
    pkceCodeVerifier: codeVerifier,
    idTokenExpected: true,
  });
  const claims = tokens.claims()!;
  const checkGroups = config.oidcRequiredGroups.length > 0;

  // Providers may only return some claims from the userinfo endpoint.
  let userInfo: Record<string, unknown> = {};
  const claimsMissing =
    claims.email === undefined || claims.email_verified === undefined || (checkGroups && claims.groups === undefined);
  if (claimsMissing && provider.serverMetadata().userinfo_endpoint) {
    userInfo = await client.fetchUserInfo(provider, tokens.access_token, claims.sub);
  }

  // Some providers return a single group as a plain string.
  const groups = [claims.groups ?? userInfo.groups].flat();
  return {
    issuer: claims.iss,
    subject: claims.sub,
    // Take the address and its verification status from the same source, as they belong together.
    email: getVerifiedEmail(claims) ?? getVerifiedEmail(userInfo),
    groups: groups.filter((group) => typeof group === "string"),
  };
}

/** Whether the provider reported that the user was denied access, or didn't consent to the login. */
export function isProviderAccessDenied(err: unknown) {
  return err instanceof client.AuthorizationResponseError && err.error === "access_denied";
}
