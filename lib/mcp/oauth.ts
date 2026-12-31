import "server-only";

import { mcpConfig, type McpConfig } from "@/lib/mcp/config";
import {
  authorizationCodeSchema,
  consentSchema,
  refreshSchema,
  registrationSchema,
  revocationSchema,
} from "@/lib/mcp/oauth-schema";
import { isValidChallenge, verifyPkce } from "@/lib/mcp/pkce";
import { providerForRedirectUri } from "@/lib/mcp/redirects";
import { hashToken, randomToken } from "@/lib/mcp/tokens";
import {
  ACCESS_TOKEN_TTL_MS,
  CODE_TTL_MS,
  CONSENT_TTL_MS,
  MCP_SCOPE,
  REFRESH_TOKEN_TTL_MS,
} from "@/lib/mcp/types";
import {
  approveAuthorization,
  consumeCode,
  countClients,
  deleteAuthorization,
  deleteUnusedClients,
  findAuthorization,
  findClient,
  findGrantByAccessHash,
  findGrantByPreviousRefreshHash,
  findGrantByRefreshHash,
  insertAuthorization,
  insertClient,
  insertGrant,
  revokeGrant,
  rotateGrant,
} from "@/lib/supabase/mcp";

/**
 * The OAuth 2.1 authorization server for the MCP endpoint: public clients,
 * PKCE S256, opaque tokens. Nothing here logs a token or a code.
 */

const HOUR_MS = 60 * 60_000;
/** Registration is open to anyone, so it is bounded from the database. */
export const REGISTRATIONS_PER_HOUR = 10;
export const MAX_CLIENTS = 100;
/**
 * A client with no grant is removed after this. Short enough that unused
 * registrations at the hourly rate cannot reach the cap.
 */
const UNUSED_CLIENT_TTL_MS = 6 * HOUR_MS;
const MAX_BODY_CHARS = 16_000;
const MAX_STATE_CHARS = 2048;

const NO_STORE_HEADERS = { "cache-control": "no-store", pragma: "no-cache" };

function reply(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE_HEADERS });
}

/** RFC 6749 §5.2 error body. */
function oauthError(
  error: string,
  description: string,
  status = 400,
): Response {
  return reply({ error, error_description: description }, status);
}

/** Runs an endpoint only when MCP is configured, and keeps failures opaque. */
async function endpoint(
  run: (config: McpConfig) => Response | Promise<Response>,
): Promise<Response> {
  const config = mcpConfig();
  if (config === null) {
    return oauthError(
      "temporarily_unavailable",
      "MCP is not configured.",
      503,
    );
  }
  try {
    return await run(config);
  } catch (error) {
    console.error(
      "oauth:",
      error instanceof Error ? error.message : "unknown error",
    );
    return oauthError("server_error", "Something went wrong.", 500);
  }
}

async function readBody(request: Request): Promise<string | null> {
  const body = await request.text();
  return body.length > MAX_BODY_CHARS ? null : body;
}

/** A urlencoded body without repeated parameters (RFC 6749 §3.2). */
async function readForm(
  request: Request,
): Promise<Record<string, string> | null> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return null;
  }
  const body = await readBody(request);
  return body === null ? null : singleParams(new URLSearchParams(body));
}

function singleParams(
  params: URLSearchParams,
): Record<string, string> | null {
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return null;
  return Object.fromEntries(params);
}

/* Discovery */

export function protectedResourceMetadata(): Promise<Response> {
  return endpoint((config) =>
    reply({
      resource: config.resource,
      authorization_servers: [config.issuer],
      scopes_supported: [MCP_SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "Levyr",
    }),
  );
}

export function authorizationServerMetadata(): Promise<Response> {
  return endpoint((config) =>
    reply({
      issuer: config.issuer,
      authorization_endpoint: `${config.issuer}/api/oauth/authorize`,
      token_endpoint: `${config.issuer}/api/oauth/token`,
      registration_endpoint: `${config.issuer}/api/oauth/register`,
      revocation_endpoint: `${config.issuer}/api/oauth/revoke`,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [MCP_SCOPE],
      authorization_response_iss_parameter_supported: true,
    }),
  );
}

/* Registration */

export function register(request: Request): Promise<Response> {
  return endpoint(async () => {
    const body = await readBody(request);
    let value: unknown = null;
    try {
      value = body === null ? null : JSON.parse(body);
    } catch {
      value = null;
    }
    const parsed = registrationSchema.safeParse(value);
    if (!parsed.success) {
      return oauthError("invalid_client_metadata", "Invalid registration.");
    }
    const redirectUris = parsed.data.redirect_uris;
    if (redirectUris.some((uri) => providerForRedirectUri(uri) === null)) {
      return oauthError(
        "invalid_redirect_uri",
        "Only Claude can register.",
      );
    }

    const now = Date.now();
    await deleteUnusedClients(new Date(now - UNUSED_CLIENT_TTL_MS));
    const [recent, total] = await Promise.all([
      countClients(new Date(now - HOUR_MS)),
      countClients(),
    ]);
    if (recent >= REGISTRATIONS_PER_HOUR || total >= MAX_CLIENTS) {
      return oauthError(
        "temporarily_unavailable",
        "Too many registrations. Try again later.",
        429,
      );
    }

    const name =
      parsed.data.client_name
        ?.replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, 200) || null;
    const client = await insertClient({
      clientId: randomToken("levyr_"),
      name,
      redirectUris,
    });

    // Whatever was asked for, every client here is public (RFC 7591 §3.2.1).
    return reply(
      {
        client_id: client.clientId,
        client_id_issued_at: Math.floor(Date.parse(client.createdAt) / 1000),
        ...(name === null ? {} : { client_name: name }),
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: MCP_SCOPE,
      },
      201,
    );
  });
}

/* Authorization */

function seeOther(location: string, status: 302 | 303): Response {
  return new Response(null, {
    status,
    headers: { ...NO_STORE_HEADERS, location },
  });
}

/** Only ever called with a redirect address that passed the allowlist. */
function clientRedirect(
  config: McpConfig,
  redirectUri: string,
  params: Record<string, string>,
  state: string | null,
  status: 302 | 303,
): Response {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  if (state !== null) url.searchParams.set("state", state);
  url.searchParams.set("iss", config.issuer);
  return seeOther(url.toString(), status);
}

/** Shown instead of redirecting when the client or address cannot be trusted. */
function refusePage(message: string): Response {
  return new Response(message, {
    status: 400,
    headers: {
      ...NO_STORE_HEADERS,
      "content-type": "text/plain; charset=utf-8",
    },
  });
}

export function authorize(request: Request): Promise<Response> {
  return endpoint(async (config) => {
    const query = new URL(request.url).searchParams;
    const params = singleParams(query);
    if (params === null) return refusePage("A parameter was repeated.");

    const { client_id: clientId, redirect_uri: redirectUri } = params;
    const client =
      clientId && clientId.length <= 200 ? await findClient(clientId) : null;
    if (client === null) {
      return refusePage(
        "Unknown client. Remove the connector and add it again.",
      );
    }
    const provider =
      redirectUri && client.redirectUris.includes(redirectUri)
        ? providerForRedirectUri(redirectUri)
        : null;
    if (provider === null) {
      return refusePage("That redirect address is not allowed.");
    }

    const state = params.state ?? null;
    const fail = (error: string, description: string) =>
      clientRedirect(
        config,
        redirectUri,
        { error, error_description: description },
        state !== null && state.length <= MAX_STATE_CHARS ? state : null,
        302,
      );

    if (state !== null && state.length > MAX_STATE_CHARS) {
      return fail("invalid_request", "state is too long.");
    }
    if (params.response_type !== "code") {
      return fail("unsupported_response_type", "Only code is supported.");
    }
    if (
      params.code_challenge_method !== "S256" ||
      !isValidChallenge(params.code_challenge ?? "")
    ) {
      return fail("invalid_request", "PKCE with S256 is required.");
    }
    if (params.resource !== undefined && params.resource !== config.resource) {
      return fail("invalid_target", "Unknown resource.");
    }

    // There is one scope, so whatever was asked for, that is what is offered.
    const authorization = await insertAuthorization({
      clientRowId: client.id,
      provider,
      redirectUri,
      state,
      codeChallenge: params.code_challenge,
      scopes: [MCP_SCOPE],
      resource: config.resource,
      expiresAt: new Date(Date.now() + CONSENT_TTL_MS).toISOString(),
    });

    // A short address, so it survives the sign-in round trip.
    return seeOther(
      `${config.issuer}/oauth/consent?request=${authorization.id}`,
      302,
    );
  });
}

/** The owner's answer. The route checks the session before calling this. */
export function decideConsent(request: Request): Promise<Response> {
  return endpoint(async (config) => {
    // A form on another site must not be able to press Allow.
    if (request.headers.get("origin") !== new URL(config.issuer).origin) {
      return oauthError("access_denied", "Wrong origin.", 403);
    }
    const parsed = consentSchema.safeParse(await readForm(request));
    if (!parsed.success) {
      return oauthError("invalid_request", "Invalid answer.");
    }
    const { request: id, decision } = parsed.data;
    const expired = () =>
      seeOther(`${config.issuer}/oauth/consent?request=${id}`, 303);

    const pending = await findAuthorization(id);
    if (
      pending === null ||
      pending.codeHash !== null ||
      pending.usedAt !== null ||
      Date.parse(pending.expiresAt) <= Date.now() ||
      providerForRedirectUri(pending.redirectUri) === null
    ) {
      return expired();
    }

    if (decision === "deny") {
      await deleteAuthorization(id);
      return clientRedirect(
        config,
        pending.redirectUri,
        { error: "access_denied" },
        pending.state,
        303,
      );
    }

    const code = randomToken();
    const approved = await approveAuthorization(
      id,
      hashToken(code, config.signingKey),
      new Date(Date.now() + CODE_TTL_MS),
    );
    if (!approved) return expired();

    return clientRedirect(
      config,
      pending.redirectUri,
      { code },
      pending.state,
      303,
    );
  });
}

/* Tokens */

function newTokenPair(config: McpConfig) {
  const accessToken = randomToken("lvat_");
  const refreshToken = randomToken("lvrt_");
  const now = Date.now();
  return {
    accessToken,
    refreshToken,
    stored: {
      accessTokenHash: hashToken(accessToken, config.signingKey),
      refreshTokenHash: hashToken(refreshToken, config.signingKey),
      expiresAt: new Date(now + ACCESS_TOKEN_TTL_MS).toISOString(),
      refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_MS).toISOString(),
    },
  };
}

function tokenResponse(
  pair: ReturnType<typeof newTokenPair>,
  scopes: string[],
): Response {
  return reply({
    access_token: pair.accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_MS / 1000,
    refresh_token: pair.refreshToken,
    scope: scopes.join(" "),
  });
}

const invalidClient = () =>
  oauthError("invalid_client", "Unknown client.", 401);
const invalidGrant = () =>
  oauthError("invalid_grant", "The code or token is not valid.");
const invalidTarget = () => oauthError("invalid_target", "Unknown resource.");

async function exchangeCode(
  config: McpConfig,
  form: Record<string, string>,
): Promise<Response> {
  const parsed = authorizationCodeSchema.safeParse(form);
  if (!parsed.success) {
    return oauthError("invalid_request", "Missing or invalid parameter.");
  }
  const input = parsed.data;
  const client = await findClient(input.client_id);
  if (client === null) return invalidClient();
  if (input.resource !== undefined && input.resource !== config.resource) {
    return invalidTarget();
  }

  // Used up first: a code gets one attempt, whatever the outcome.
  const authorization = await consumeCode(
    hashToken(input.code, config.signingKey),
    new Date(),
  );
  if (
    authorization === null ||
    authorization.clientRowId !== client.id ||
    authorization.redirectUri !== input.redirect_uri ||
    authorization.resource !== config.resource ||
    !verifyPkce(input.code_verifier, authorization.codeChallenge)
  ) {
    return invalidGrant();
  }

  const pair = newTokenPair(config);
  await insertGrant({
    clientRowId: client.id,
    provider: authorization.provider,
    scopes: authorization.scopes,
    resource: authorization.resource,
    ...pair.stored,
  });
  return tokenResponse(pair, authorization.scopes);
}

async function refresh(
  config: McpConfig,
  form: Record<string, string>,
): Promise<Response> {
  const parsed = refreshSchema.safeParse(form);
  if (!parsed.success) {
    return oauthError("invalid_request", "Missing or invalid parameter.");
  }
  const input = parsed.data;
  const client = await findClient(input.client_id);
  if (client === null) return invalidClient();
  if (input.resource !== undefined && input.resource !== config.resource) {
    return invalidTarget();
  }

  const hash = hashToken(input.refresh_token, config.signingKey);
  const grant = await findGrantByRefreshHash(hash);
  if (grant === null) {
    // A rotated-out token coming back means two parties hold it.
    const reused = await findGrantByPreviousRefreshHash(hash);
    if (reused !== null) await revokeGrant(reused.id);
    return invalidGrant();
  }
  if (
    grant.clientRowId !== client.id ||
    grant.revokedAt !== null ||
    grant.resource !== config.resource ||
    Date.parse(grant.refreshExpiresAt) <= Date.now()
  ) {
    return invalidGrant();
  }

  const pair = newTokenPair(config);
  const rotated = await rotateGrant({
    id: grant.id,
    oldRefreshHash: hash,
    ...pair.stored,
  });
  return rotated ? tokenResponse(pair, grant.scopes) : invalidGrant();
}

export function token(request: Request): Promise<Response> {
  return endpoint(async (config) => {
    const form = await readForm(request);
    if (form === null) {
      return oauthError("invalid_request", "Send a urlencoded form.");
    }
    if (form.grant_type === "authorization_code") {
      return exchangeCode(config, form);
    }
    if (form.grant_type === "refresh_token") return refresh(config, form);
    return oauthError("unsupported_grant_type", "Unsupported grant type.");
  });
}

/** RFC 7009: ends the whole grant; an unknown token is not an error. */
export function revoke(request: Request): Promise<Response> {
  return endpoint(async (config) => {
    const parsed = revocationSchema.safeParse(await readForm(request));
    if (!parsed.success) {
      return oauthError("invalid_request", "Missing or invalid parameter.");
    }
    const client = await findClient(parsed.data.client_id);
    if (client === null) return invalidClient();

    const hash = hashToken(parsed.data.token, config.signingKey);
    const grant =
      (await findGrantByRefreshHash(hash)) ??
      (await findGrantByAccessHash(hash)) ??
      (await findGrantByPreviousRefreshHash(hash));
    if (grant !== null && grant.clientRowId === client.id) {
      await revokeGrant(grant.id);
    }
    return new Response(null, { status: 200, headers: NO_STORE_HEADERS });
  });
}
