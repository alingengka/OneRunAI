/**
 * OneRun's own OAuth 2.1 authorization server for the Claude connector:
 * dynamic client registration, authorization code with PKCE (S256), refresh
 * token rotation and revocation. The person signs in with their normal OneRun
 * (Supabase) account on /oauth/consent; the tokens handed to Claude are
 * random strings stored as SHA-256, good only for /api/mcp.
 *
 * Supabase's own OAuth server (beta) refused Claude's requests (a public
 * client, `resource`, `offline_access` each made it answer 400), see
 * https://github.com/supabase/auth/issues/2820.
 */
import { createHash, randomBytes } from "node:crypto";
import { trustedRedirect } from "@/lib/oauth-redirect";

export const AUTHORIZE_PATH = "/oauth/consent";
export const TOKEN_PATH = "/api/oauth/token";
export const REGISTER_PATH = "/api/oauth/register";
export const REVOKE_PATH = "/api/oauth/revoke";
export const SCOPE = "subtitles";

const CODE_TTL_MS = 5 * 60_000;
const ACCESS_TTL_S = 60 * 60;
const REFRESH_TTL_MS = 90 * 24 * 60 * 60_000;

/* ----------------------------------- store ---------------------------------- */

export type ClientRow = { id: string; name: string; redirect_uris: string[] };
export type CodeRow = {
  code_hash: string;
  client_id: string;
  user_id: string;
  redirect_uri: string;
  code_challenge: string;
  scope: string;
  resource: string | null;
  expires_at: string;
  used_at: string | null;
};
export type GrantRow = {
  id: string;
  client_id: string;
  user_id: string;
  scope: string;
  access_hash: string;
  access_expires_at: string;
  refresh_hash: string;
  refresh_expires_at: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};
type TokenPatch = Pick<
  GrantRow,
  "access_hash" | "access_expires_at" | "refresh_hash" | "refresh_expires_at"
>;

export type OAuthStore = {
  insertClient(row: ClientRow): Promise<void>;
  getClient(id: string): Promise<ClientRow | null>;
  insertCode(row: CodeRow): Promise<void>;
  /** Marks an unused code used and returns it; null when unknown or already used. */
  takeCode(hash: string, now: string): Promise<CodeRow | null>;
  insertGrant(row: GrantRow): Promise<void>;
  /** Swaps the tokens of the live grant holding this refresh token. */
  rotate(refreshHash: string, patch: TokenPatch, now: string): Promise<GrantRow | null>;
  findByAccess(hash: string): Promise<GrantRow | null>;
  touch(id: string, at: string): Promise<void>;
  listGrants(userId: string): Promise<(GrantRow & { client_name: string })[]>;
  revokeClient(userId: string, clientId: string, at: string): Promise<void>;
  revokeToken(hash: string, at: string): Promise<void>;
};

type Result<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type Filter<T> = Result<T> & {
  eq(column: string, value: string): Filter<T>;
  is(column: string, value: null): Filter<T>;
  gt(column: string, value: string): Filter<T>;
  or(filter: string): Filter<T>;
  order(column: string, opts: { ascending: boolean }): Filter<T>;
  select(columns?: string): Filter<T>;
  maybeSingle(): Result<T extends (infer R)[] ? R : T>;
};
type Table<T> = {
  insert(row: Partial<T>): Result<T[]>;
  update(row: Partial<T>): Filter<T[]>;
  select(columns?: string): Filter<T[]>;
};

async function check<T>(query: Result<T>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(`OAuth store: ${error.message}`);
  return data;
}

/** The tables of supabase/migrations/20261201090000_connector_oauth.sql. */
export async function supabaseStore(): Promise<OAuthStore> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // The tables are newer than the generated database types.
  const table = <T>(name: string) => supabaseAdmin.from(name as never) as unknown as Table<T>;
  const clients = () => table<ClientRow>("oauth_clients");
  const codes = () => table<CodeRow>("oauth_codes");
  const grants = () => table<GrantRow>("oauth_grants");
  return {
    insertClient: async (row) => void (await check(clients().insert(row))),
    getClient: async (id) => check(clients().select("*").eq("id", id).maybeSingle()),
    insertCode: async (row) => void (await check(codes().insert(row))),
    takeCode: async (hash, now) =>
      (
        await check(
          codes().update({ used_at: now }).eq("code_hash", hash).is("used_at", null).select("*"),
        )
      )?.[0] ?? null,
    insertGrant: async (row) => void (await check(grants().insert(row))),
    rotate: async (refreshHash, patch, now) =>
      (
        await check(
          grants()
            .update(patch)
            .eq("refresh_hash", refreshHash)
            .is("revoked_at", null)
            .gt("refresh_expires_at", now)
            .select("*"),
        )
      )?.[0] ?? null,
    findByAccess: async (hash) => check(grants().select("*").eq("access_hash", hash).maybeSingle()),
    touch: async (id, at) => void (await check(grants().update({ last_used_at: at }).eq("id", id))),
    listGrants: async (userId) => {
      const rows =
        (await check(
          grants()
            .select("*")
            .eq("user_id", userId)
            .is("revoked_at", null)
            .order("created_at", { ascending: false }),
        )) ?? [];
      const names = new Map<string, string>();
      for (const id of new Set(rows.map((row) => row.client_id))) {
        names.set(id, (await check(clients().select("*").eq("id", id).maybeSingle()))?.name ?? "");
      }
      return rows.map((row) => ({ ...row, client_name: names.get(row.client_id) ?? "" }));
    },
    revokeClient: async (userId, clientId, at) =>
      void (await check(
        grants()
          .update({ revoked_at: at })
          .eq("user_id", userId)
          .eq("client_id", clientId)
          .is("revoked_at", null),
      )),
    revokeToken: async (hash, at) =>
      void (await check(
        grants()
          .update({ revoked_at: at })
          .or(`access_hash.eq.${hash},refresh_hash.eq.${hash}`)
          .is("revoked_at", null),
      )),
  };
}

/** For tests: the same behaviour in memory. */
export function memoryStore(): OAuthStore {
  const clients = new Map<string, ClientRow>();
  const codes = new Map<string, CodeRow>();
  const grants: GrantRow[] = [];
  return {
    insertClient: async (row) => void clients.set(row.id, { ...row }),
    getClient: async (id) => clients.get(id) ?? null,
    insertCode: async (row) => void codes.set(row.code_hash, { ...row }),
    takeCode: async (hash, now) => {
      const row = codes.get(hash);
      if (!row || row.used_at) return null;
      row.used_at = now;
      return { ...row };
    },
    insertGrant: async (row) => void grants.push({ ...row }),
    rotate: async (refreshHash, patch, now) => {
      const row = grants.find(
        (g) => g.refresh_hash === refreshHash && !g.revoked_at && g.refresh_expires_at > now,
      );
      if (!row) return null;
      Object.assign(row, patch);
      return { ...row };
    },
    findByAccess: async (hash) => grants.find((g) => g.access_hash === hash) ?? null,
    touch: async (id, at) => {
      const row = grants.find((g) => g.id === id);
      if (row) row.last_used_at = at;
    },
    listGrants: async (userId) =>
      grants
        .filter((g) => g.user_id === userId && !g.revoked_at)
        .map((g) => ({ ...g, client_name: clients.get(g.client_id)?.name ?? "" })),
    revokeClient: async (userId, clientId, at) => {
      for (const g of grants) {
        if (g.user_id === userId && g.client_id === clientId && !g.revoked_at) g.revoked_at = at;
      }
    },
    revokeToken: async (hash, at) => {
      for (const g of grants) {
        if ((g.access_hash === hash || g.refresh_hash === hash) && !g.revoked_at) g.revoked_at = at;
      }
    },
  };
}

/* ---------------------------------- helpers --------------------------------- */

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const token = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;
const iso = (ms: number) => new Date(ms).toISOString();

/** The public origin of this request (Vercel sends the real host). */
export function originOf(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version",
};

export const preflight = () => new Response(null, { status: 204, headers: CORS });

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(body, {
    status,
    headers: { ...CORS, "cache-control": "no-store", pragma: "no-cache", ...extra },
  });

const oauthError = (error: string, description: string, status = 400) =>
  json({ error, error_description: description }, status);

async function readParams(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(body).filter((e): e is [string, string] => typeof e[1] === "string"),
    );
  }
  return Object.fromEntries(new URLSearchParams(await request.text()));
}

/** A resource indicator, when given, must name the MCP endpoint. */
function resourceOk(resource: string | null | undefined): boolean {
  if (!resource) return true;
  try {
    return new URL(resource).pathname.replace(/\/$/, "") === "/api/mcp";
  } catch {
    return false;
  }
}

/* --------------------------------- metadata --------------------------------- */

/** RFC 8414 metadata, at /.well-known/oauth-authorization-server. */
export function authServerMetadata(request: Request): Response {
  const origin = originOf(request);
  return json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}${AUTHORIZE_PATH}`,
      token_endpoint: `${origin}${TOKEN_PATH}`,
      registration_endpoint: `${origin}${REGISTER_PATH}`,
      revocation_endpoint: `${origin}${REVOKE_PATH}`,
      scopes_supported: [SCOPE],
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      service_documentation: `${origin}/claude`,
    },
    200,
    { "cache-control": "public, max-age=300" },
  );
}

/* ------------------------------- registration ------------------------------- */

/** RFC 7591 dynamic registration: only clients that hand sign-ins to Claude or localhost. */
export async function handleRegister(request: Request, store: OAuthStore): Promise<Response> {
  const body = (await request.json().catch(() => null)) as {
    client_name?: unknown;
    redirect_uris?: unknown;
  } | null;
  const uris = Array.isArray(body?.redirect_uris)
    ? body.redirect_uris.filter((u): u is string => typeof u === "string")
    : [];
  if (!uris.length || uris.length > 5) {
    return oauthError("invalid_redirect_uri", "Give one to five redirect_uris.");
  }
  if (!uris.every((uri) => trustedRedirect(uri))) {
    return oauthError(
      "invalid_redirect_uri",
      "OneRun only signs in to Claude (claude.ai, claude.com) or an app on this computer.",
    );
  }
  const name =
    typeof body?.client_name === "string" && body.client_name.trim()
      ? body.client_name.trim().slice(0, 100)
      : "Claude";
  const client: ClientRow = { id: randomBytes(16).toString("hex"), name, redirect_uris: uris };
  await store.insertClient(client);
  return json(
    {
      client_id: client.id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: client.name,
      redirect_uris: client.redirect_uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    },
    201,
  );
}

/* ------------------------------- authorization ------------------------------ */

export type AuthorizeParams = {
  response_type?: string | undefined;
  client_id?: string | undefined;
  redirect_uri?: string | undefined;
  code_challenge?: string | undefined;
  code_challenge_method?: string | undefined;
  state?: string | undefined;
  scope?: string | undefined;
  resource?: string | undefined;
};

export type AuthorizeCheck =
  | { ok: true; client: ClientRow; trust: "claude" | "local" }
  /** `redirect` is set only when the error may be sent back to the app. */
  | { ok: false; message: string; redirect?: string };

function withQuery(uri: string, params: Record<string, string | undefined>): string {
  const url = new URL(uri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Checks a sign-in request before the consent screen shows. */
export async function checkAuthorize(
  params: AuthorizeParams,
  store: OAuthStore,
  issuer: string,
): Promise<AuthorizeCheck> {
  const client = params.client_id ? await store.getClient(params.client_id) : null;
  if (!client) return { ok: false, message: "unknown_client" };
  const uri =
    params.redirect_uri ?? (client.redirect_uris.length === 1 ? client.redirect_uris[0] : "");
  const trust = uri ? trustedRedirect(uri) : null;
  // Never send anyone to an address the app did not register, or one we do not trust.
  if (!uri || !client.redirect_uris.includes(uri) || !trust) {
    return { ok: false, message: "bad_redirect" };
  }
  const back = (error: string, description: string) => ({
    ok: false as const,
    message: error,
    redirect: withQuery(uri, {
      error,
      error_description: description,
      state: params.state,
      iss: issuer,
    }),
  });
  if (params.response_type !== "code") {
    return back("unsupported_response_type", "Only response_type=code.");
  }
  if (!params.code_challenge || params.code_challenge_method !== "S256") {
    return back("invalid_request", "PKCE with S256 is required.");
  }
  if (!resourceOk(params.resource)) return back("invalid_target", "Unknown resource.");
  return { ok: true, client, trust };
}

/** After the person allows it: a one-time code sent back to the app. */
export async function approveAuthorize(
  params: AuthorizeParams,
  userId: string,
  store: OAuthStore,
  issuer: string,
): Promise<{ redirect: string } | { error: string }> {
  const checked = await checkAuthorize(params, store, issuer);
  if (!checked.ok)
    return checked.redirect ? { redirect: checked.redirect } : { error: checked.message };
  const uri = params.redirect_uri ?? checked.client.redirect_uris[0]!;
  const code = token("orc_code");
  await store.insertCode({
    code_hash: sha256(code),
    client_id: checked.client.id,
    user_id: userId,
    redirect_uri: uri,
    code_challenge: params.code_challenge!,
    scope: SCOPE,
    resource: params.resource ?? null,
    expires_at: iso(Date.now() + CODE_TTL_MS),
    used_at: null,
  });
  return { redirect: withQuery(uri, { code, state: params.state, iss: issuer }) };
}

/** The person said no: tell the app, if it is one we may send them to. */
export async function denyAuthorize(
  params: AuthorizeParams,
  store: OAuthStore,
  issuer: string,
): Promise<{ redirect: string } | { error: string }> {
  const checked = await checkAuthorize(params, store, issuer);
  if (!checked.ok)
    return checked.redirect ? { redirect: checked.redirect } : { error: checked.message };
  const uri = params.redirect_uri ?? checked.client.redirect_uris[0]!;
  return {
    redirect: withQuery(uri, {
      error: "access_denied",
      error_description: "The person did not allow access.",
      state: params.state,
      iss: issuer,
    }),
  };
}

/* ----------------------------------- tokens --------------------------------- */

async function issue(
  store: OAuthStore,
  base: Pick<GrantRow, "client_id" | "user_id" | "scope">,
  refreshHash?: string,
): Promise<Response> {
  const access = token("orc_at");
  const refresh = token("orc_rt");
  const now = Date.now();
  const patch: TokenPatch = {
    access_hash: sha256(access),
    access_expires_at: iso(now + ACCESS_TTL_S * 1000),
    refresh_hash: sha256(refresh),
    refresh_expires_at: iso(now + REFRESH_TTL_MS),
  };
  if (refreshHash) {
    const rotated = await store.rotate(refreshHash, patch, iso(now));
    if (!rotated) return oauthError("invalid_grant", "The refresh token is not valid.");
  } else {
    await store.insertGrant({
      id: crypto.randomUUID(),
      ...base,
      ...patch,
      created_at: iso(now),
      last_used_at: null,
      revoked_at: null,
    });
  }
  return json({
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL_S,
    refresh_token: refresh,
    scope: base.scope || SCOPE,
  });
}

/** The token endpoint: authorization_code (with PKCE) and refresh_token grants. */
export async function handleToken(request: Request, store: OAuthStore): Promise<Response> {
  const params = await readParams(request);
  const now = iso(Date.now());
  if (params["grant_type"] === "authorization_code") {
    const code = params["code"];
    if (!code) return oauthError("invalid_request", "code is required.");
    const row = await store.takeCode(sha256(code), now);
    if (!row || row.expires_at <= now) {
      return oauthError("invalid_grant", "The code is not valid or has expired.");
    }
    if (params["client_id"] && params["client_id"] !== row.client_id) {
      return oauthError("invalid_grant", "The code belongs to another client.");
    }
    if (params["redirect_uri"] && params["redirect_uri"] !== row.redirect_uri) {
      return oauthError("invalid_grant", "redirect_uri does not match.");
    }
    const verifier = params["code_verifier"] ?? "";
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    if (!verifier || challenge !== row.code_challenge) {
      return oauthError("invalid_grant", "code_verifier does not match.");
    }
    if (!resourceOk(params["resource"])) return oauthError("invalid_target", "Unknown resource.");
    return issue(store, { client_id: row.client_id, user_id: row.user_id, scope: row.scope });
  }
  if (params["grant_type"] === "refresh_token") {
    const refresh = params["refresh_token"];
    if (!refresh) return oauthError("invalid_request", "refresh_token is required.");
    return issue(store, { client_id: "", user_id: "", scope: SCOPE }, sha256(refresh));
  }
  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

/** RFC 7009: revoking an access or refresh token ends the whole connection. */
export async function handleRevoke(request: Request, store: OAuthStore): Promise<Response> {
  const params = await readParams(request);
  if (params["token"]) await store.revokeToken(sha256(params["token"]), iso(Date.now()));
  return new Response(null, { status: 200, headers: CORS });
}

/** The OneRun account behind an access token, or null. */
export async function verifyAccessToken(
  value: string,
  store: OAuthStore,
): Promise<{ userId: string } | null> {
  if (!value.startsWith("orc_at_")) return null;
  const grant = await store.findByAccess(sha256(value));
  const now = iso(Date.now());
  if (!grant || grant.revoked_at || grant.access_expires_at <= now) return null;
  // At most once a minute: it only feeds "last used".
  if (!grant.last_used_at || Date.parse(now) - Date.parse(grant.last_used_at) > 60_000) {
    void store.touch(grant.id, now).catch(() => undefined);
  }
  return { userId: grant.user_id };
}

/* ------------------------------ connected apps ------------------------------ */

export type ConnectedApp = {
  clientId: string;
  name: string;
  grantedAt: string;
  lastUsedAt: string | null;
};

/** One entry per app, newest connection first. */
export async function connectedApps(userId: string, store: OAuthStore): Promise<ConnectedApp[]> {
  const byClient = new Map<string, ConnectedApp>();
  for (const grant of await store.listGrants(userId)) {
    const seen = byClient.get(grant.client_id);
    const lastUsed = [seen?.lastUsedAt, grant.last_used_at].filter(Boolean).sort().pop() ?? null;
    byClient.set(grant.client_id, {
      clientId: grant.client_id,
      name: grant.client_name || "Claude",
      grantedAt: seen && seen.grantedAt > grant.created_at ? seen.grantedAt : grant.created_at,
      lastUsedAt: lastUsed,
    });
  }
  return [...byClient.values()].sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));
}

export async function disconnectApp(userId: string, clientId: string, store: OAuthStore) {
  await store.revokeClient(userId, clientId, iso(Date.now()));
}
