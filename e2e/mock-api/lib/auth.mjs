// Bearer tokens for the mock: `mock-access.<userKey>` and
// `mock-refresh.<userKey>`. Not secure, not meant to be.
import { publicUser } from "../data/users.mjs";
import { problem } from "./http.mjs";

export function createAuth(state) {
  const authenticate = (header) => {
    if (!header) return { user: null, error: null };
    const m = /^Bearer\s+mock-access\.(.+)$/i.exec(header);
    if (!m) return { user: null, error: "invalid_token" };
    const user = state.userByKey(m[1]);
    if (!user || !user.enabled) return { user: null, error: "invalid_token" };
    return { user, error: null };
  };

  const tokens = (user) => ({
    accessToken: `mock-access.${user.key}`,
    refreshToken: `mock-refresh.${user.key}`,
    tokenType: "Bearer",
    expiresInSeconds: 900,
    user: publicUser(user),
  });

  return { authenticate, tokens };
}

/** 401 unless signed in; with `roles`, 403 unless the role is one of them. */
export function requireUser(ctx, roles) {
  if (!ctx.user) return { error: problem(401, "unauthenticated", "Sign in to continue") };
  if (roles && !roles.includes(ctx.user.role)) return { error: problem(403, "forbidden", "Not allowed") };
  return { user: ctx.user };
}

export const isSeller = (user) => user && (user.role === "OWNER" || user.role === "AGENT");
