// Bearer tokens for the mock: `mock-access.<userKey>` and
// `mock-refresh.<userKey>`. Not secure, not meant to be. After "Sign out of
// all devices" (POST /auth/logout-all) a user's new tokens carry a generation,
// `mock-access.<userKey>~g<n>`. As in the real API (identity-service
// RefreshTokenStore.revokeAll), only refresh tokens of an earlier generation
// are revoked (401 on /auth/refresh); access tokens are stateless 15-minute
// JWTs there, so an earlier one keeps working until it expires. The mock has
// no clock for that: a token with `~expired` appended (any access token)
// answers 401, as an expired JWT does, so a test can stand in for the
// 15 minutes passing.
import { publicUser } from "../data/users.mjs";
import { problem } from "./http.mjs";

export function createAuth(state) {
  const authenticate = (header) => {
    if (!header) return { user: null, error: null };
    const m = /^Bearer\s+mock-access\.(.+)$/i.exec(header);
    if (!m) return { user: null, error: "invalid_token" };
    if (/~expired$/.test(m[1])) return { user: null, error: "invalid_token" };
    const user = userOfAccessToken(state, m[1]);
    if (!user || !user.enabled) return { user: null, error: "invalid_token" };
    return { user, error: null };
  };

  const tokens = (user) => ({
    accessToken: `mock-access.${user.key}${generationSuffix(user)}`,
    refreshToken: `mock-refresh.${user.key}${generationSuffix(user)}`,
    tokenType: "Bearer",
    expiresInSeconds: 900,
    user: publicUser(user),
  });

  return { authenticate, tokens };
}

const generationSuffix = (user) => (user.sessionGeneration ? `~g${user.sessionGeneration}` : "");

/** The user an access token's `<userKey>[~g<n>]` part names, whatever its generation (stateless until it expires). */
function userOfAccessToken(state, rest) {
  const m = /^(.+?)(?:~g(\d+))?$/.exec(rest);
  return m ? state.userByKey(m[1]) ?? null : null;
}

/**
 * The user a refresh token's `<userKey>[~g<n>]` part names, or null when there is none or the token is from
 * before the user's last "sign out of all devices" (revoked).
 */
export function userOfToken(state, rest) {
  const m = /^(.+?)(?:~g(\d+))?$/.exec(rest);
  const user = m ? state.userByKey(m[1]) : null;
  if (!user) return null;
  return Number(m[2] ?? 0) === (user.sessionGeneration ?? 0) ? user : null;
}

/** 401 unless signed in; with `roles`, 403 unless the role is one of them. */
export function requireUser(ctx, roles) {
  if (!ctx.user) return { error: problem(401, "unauthenticated", "Sign in to continue") };
  if (roles && !roles.includes(ctx.user.role)) return { error: problem(403, "forbidden", "Not allowed") };
  return { user: ctx.user };
}

export const isSeller = (user) => user && (user.role === "OWNER" || user.role === "AGENT");
