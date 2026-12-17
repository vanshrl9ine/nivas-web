// §3.7 identity: sign-in, OTP, password reset, account. Every OTP is 123456.
// Reset and email-verification tokens are readable by tests at
// GET /__recorded?kind=password-reset and kind=email-verify.
import { DEMO_PASSWORD, MOCK_OTP_CODE, publicUser } from "../data/users.mjs";
import { requireUser, userOfToken } from "../lib/auth.mjs";
import { PRIVATE, empty, fieldErrors, json, ok, problem, scenarioFor } from "../lib/http.mjs";
import { isoNow, newId } from "../lib/util.mjs";
import { releasePlacements } from "./listings.mjs";
import { smsUnavailable } from "./leads.mjs";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^(\+91)?[6-9]\d{9}$/;
const RERA = /^[A-Z0-9/-]{8,50}$/i;
const normalisePhone = (p) => {
  const digits = String(p ?? "").replace(/[\s-]/g, "");
  return digits.startsWith("+91") ? digits : `+91${digits}`;
};
const mask = (phone) => `${phone.slice(0, 3)}******${phone.slice(-4)}`;
const passwordOf = (user) => user.password ?? (user.hasPassword ? DEMO_PASSWORD : null);

export function register(router, { tokens }) {
  router.add("POST", "/api/v1/auth/register", ({ body, state, mode }) => {
    if (mode === "rate-limited") return problem(429, "rate_limited", "Too many sign-ups", {}, { "Retry-After": "3600" });
    const errors = [];
    if (!EMAIL.test(String(body?.email ?? ""))) errors.push({ field: "email", code: "invalid", message: "Enter a valid email" });
    if (String(body?.password ?? "").length < 10) errors.push({ field: "password", code: "weak_password", message: "Use at least 10 characters" });
    if (!String(body?.fullName ?? "").trim()) errors.push({ field: "fullName", code: "required", message: "Enter your name" });
    if (body?.phone && !PHONE.test(String(body.phone).replace(/[\s-]/g, ""))) errors.push({ field: "phone", code: "invalid", message: "Enter a 10-digit mobile number" });
    const role = body?.role ?? "SEEKER";
    if (!["SEEKER", "OWNER", "AGENT"].includes(role)) errors.push({ field: "role", code: "invalid", message: "Unknown role" });
    if (errors.length) return fieldErrors(errors);
    if (state.users.some((u) => u.email && u.email.toLowerCase() === body.email.toLowerCase())) return problem(409, "email_in_use", "An account with this email exists");
    const key = newId("user");
    const user = {
      key, id: key, email: body.email, fullName: body.fullName.trim(), phone: body.phone ? normalisePhone(body.phone) : null, role,
      emailVerified: false, phoneVerified: false, hasPassword: true, password: body.password,
      sellerType: role === "SEEKER" ? null : role, agencyName: null, agentReraNumber: null, agentReraState: null, enabled: true, createdAt: isoNow(),
    };
    state.users.push(user);
    state.record("register", { role });
    return json(201, tokens(user));
  }, { group: "auth" });

  router.add("POST", "/api/v1/auth/login", ({ body, state }) => {
    const email = String(body?.email ?? "").toLowerCase();
    const user = state.users.find((u) => u.email && u.email.toLowerCase() === email);
    const failures = state.seen;
    const failKey = `login-fail:${email}`;
    // Ten failures within 15 minutes lock the address for the rest of that window (Retry-After 900).
    const windowStart = Date.now() - 15 * 60 * 1000;
    const count = [...failures].filter((k) => k.startsWith(`${failKey}#`) && Number(k.split("#")[1]) > windowStart).length;
    if (count >= 10) return problem(429, "rate_limited", "Too many attempts", {}, { "Retry-After": "900" });
    if (!user || !user.enabled || passwordOf(user) !== body?.password) {
      failures.add(`${failKey}#${Date.now()}#${Math.random()}`);
      return problem(401, "invalid_credentials", "Email or password is wrong");
    }
    return ok(tokens(user));
  }, { group: "auth" });

  router.add("POST", "/api/v1/auth/refresh", ({ body, state }) => {
    const m = /^mock-refresh\.(.+)$/.exec(String(body?.refreshToken ?? ""));
    const user = m ? userOfToken(state, m[1]) : null;
    if (!user || !user.enabled) return problem(401, "invalid_token", "Sign in again");
    return ok(tokens(user));
  }, { group: "auth" });

  router.add("POST", "/api/v1/auth/logout", () => empty(204), { group: "auth" });
  // Revokes every refresh token of the user, this session's included (UAT-225), as RefreshTokenStore.revokeAll
  // does: each browser is signed out at its next refresh. Access tokens already issued work until they expire.
  router.add("POST", "/api/v1/auth/logout-all", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    user.sessionGeneration = (user.sessionGeneration ?? 0) + 1;
    ctx.state.record("logout-all", { userId: user.id });
    return empty(204);
  }, { group: "auth" });

  router.add("POST", "/api/v1/auth/otp/request", (ctx) => {
    const { body, state } = ctx;
    const channel = body?.channel ?? "SMS";
    if (!["SMS", "WHATSAPP"].includes(channel)) return problem(400, "invalid_parameter", "channel must be SMS or WHATSAPP");
    if (channel === "WHATSAPP" && scenarioFor(state, "whatsapp", ctx.path) !== "on") return problem(400, "channel_unavailable", "WhatsApp is not available");
    if (channel === "SMS" && smsUnavailable(ctx)) return problem(503, "sms_unavailable", "We can't send text messages right now");
    if (!PHONE.test(String(body?.phone ?? "").replace(/[\s-]/g, ""))) return fieldErrors([{ field: "phone", code: "invalid", message: "Enter a 10-digit mobile number" }]);
    const phone = normalisePhone(body.phone);
    state.otpRequests.push({ phone, purpose: "SIGN_IN", at: new Date().toISOString() });
    state.record("otp", { purpose: "SIGN_IN", channel });
    return json(202, { phone: mask(phone), resendAfterSeconds: 30, expiresInSeconds: 300 });
  }, { group: "otp" });

  router.add("POST", "/api/v1/auth/otp/verify", ({ body, state }) => {
    const phone = normalisePhone(body?.phone);
    if (body?.code !== MOCK_OTP_CODE || !state.otpRequests.some((r) => r.phone === phone && r.purpose === "SIGN_IN")) {
      return problem(400, "invalid_code", "That code is wrong or expired");
    }
    let user = state.users.find((u) => u.phone === phone);
    if (!user) {
      const key = newId("user");
      user = {
        key, id: key, email: null, fullName: body.fullName ?? null, phone, role: ["OWNER", "AGENT"].includes(body.role) ? body.role : "SEEKER",
        emailVerified: false, phoneVerified: true, hasPassword: false, sellerType: null, agencyName: null, agentReraNumber: null,
        agentReraState: null, enabled: true, createdAt: isoNow(),
      };
      state.users.push(user);
    }
    user.phoneVerified = true;
    user.otpVerifiedAt = Date.now();
    return ok(tokens(user));
  }, { group: "otp" });

  router.add("GET", "/api/v1/auth/me", (ctx) => {
    const { user, error } = requireUser(ctx);
    return error ?? ok(publicUser(user), PRIVATE);
  }, { group: "account" });

  router.add("PATCH", "/api/v1/auth/me/profile", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const b = ctx.body ?? {};
    if (b.agentReraNumber && !RERA.test(b.agentReraNumber)) return problem(400, "invalid_rera_number", "Check the RERA number");
    if (b.sellerType && !["OWNER", "AGENT"].includes(b.sellerType)) return fieldErrors([{ field: "sellerType", code: "invalid", message: "OWNER or AGENT" }]);
    for (const f of ["fullName", "sellerType", "agencyName", "agentReraNumber", "agentReraState"]) if (b[f] !== undefined) user[f] = b[f];
    user.sourceVersion = (user.sourceVersion ?? 1) + 1; // the seller profile version in the SEO ETag
    ctx.state.record("profile-updated", { fields: Object.keys(b) });
    return ok(publicUser(user), PRIVATE);
  }, { group: "account" });

  router.add("POST", "/api/v1/auth/me/email", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const email = String(ctx.body?.email ?? "");
    if (!EMAIL.test(email)) return fieldErrors([{ field: "email", code: "invalid", message: "Enter a valid email" }]);
    if (ctx.state.users.some((u) => u !== user && u.email && u.email.toLowerCase() === email.toLowerCase())) return problem(409, "email_in_use", "This email is used by another account");
    const token = `mock-email-verify.${user.key}.${Buffer.from(email).toString("base64url")}`;
    ctx.state.record("email-verify", { userKey: user.key, token });
    return json(202, {});
  }, { group: "account" });

  router.add("POST", "/api/v1/auth/email/verify", ({ body, state }) => {
    const m = /^mock-email-verify\.([^.]+)\.(.+)$/.exec(String(body?.token ?? ""));
    const user = m ? state.userByKey(m[1]) : null;
    if (!user) return problem(400, "invalid_token", "This link is invalid or has expired");
    user.email = Buffer.from(m[2], "base64url").toString("utf8");
    user.emailVerified = true;
    return ok(publicUser(user), PRIVATE);
  }, { group: "account" });

  router.add("POST", "/api/v1/auth/me/password", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const b = ctx.body ?? {};
    if (user.hasPassword && b.currentPassword !== passwordOf(user)) return problem(403, "reauth_required", "Confirm your current password");
    if (!user.hasPassword && !(user.otpVerifiedAt && Date.now() - user.otpVerifiedAt < 10 * 60 * 1000)) return problem(403, "reauth_required", "Verify your phone again first");
    if (String(b.newPassword ?? "").length < 10) return problem(400, "weak_password", "Use at least 10 characters");
    user.password = b.newPassword;
    user.hasPassword = true;
    ctx.state.record("password-changed", { userKey: user.key });
    return empty(204);
  }, { group: "account" });

  router.add("DELETE", "/api/v1/auth/me", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const b = ctx.body ?? {};
    if (b.confirm !== "DELETE") return fieldErrors([{ field: "confirm", code: "required", message: "Type DELETE to confirm" }]);
    if (user.hasPassword && b.currentPassword !== passwordOf(user)) return problem(403, "reauth_required", "Confirm your current password");
    if (!user.hasPassword && !(user.otpVerifiedAt && Date.now() - user.otpVerifiedAt < 10 * 60 * 1000)) return problem(403, "reauth_required", "Verify your phone again first");
    deactivate(ctx.state, user);
    ctx.state.record("account-deleted", { userKey: user.key });
    return empty(204);
  }, { group: "account" });

  router.add("POST", "/api/v1/auth/password/forgot", ({ body, state }) => {
    const email = body?.email ? String(body.email).toLowerCase() : null;
    const phone = body?.phone ? normalisePhone(body.phone) : null;
    const user = state.users.find((u) => (email && u.email?.toLowerCase() === email) || (phone && u.phone === phone));
    if (user) state.record("password-reset", { userKey: user.key, token: `mock-reset.${user.key}`, channel: email ? "EMAIL" : "SMS" });
    return json(202, {});
  }, { group: "auth" });

  router.add("POST", "/api/v1/auth/password/reset", ({ body, state }) => {
    let user = null;
    const m = /^mock-reset\.(.+)$/.exec(String(body?.token ?? ""));
    if (m) user = state.userByKey(m[1]);
    else if (body?.phone && body?.code === MOCK_OTP_CODE) user = state.users.find((u) => u.phone === normalisePhone(body.phone));
    if (!user) return problem(400, "invalid_token", "This reset link is invalid or has expired");
    if (String(body.newPassword ?? "").length < 10) return fieldErrors([{ field: "newPassword", code: "weak_password", message: "Use at least 10 characters" }]);
    user.password = body.newPassword;
    user.hasPassword = true;
    return empty(204);
  }, { group: "auth" });

  router.add("POST", "/api/v1/auth/me/phone/request", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    if (smsUnavailable(ctx)) return problem(503, "sms_unavailable", "We can't send text messages right now");
    if (!PHONE.test(String(ctx.body?.phone ?? "").replace(/[\s-]/g, ""))) return fieldErrors([{ field: "phone", code: "invalid", message: "Enter a 10-digit mobile number" }]);
    const phone = normalisePhone(ctx.body.phone);
    // Review B3-W1-3: always 202, so the request step tells no one whose number it is; a taken number gets no code.
    if (phoneTaken(ctx.state, user, phone)) return json(202, {});
    ctx.state.otpRequests.push({ phone, purpose: "VERIFY_PHONE", at: new Date().toISOString() });
    ctx.state.record("otp", { purpose: "VERIFY_PHONE", channel: "SMS" });
    return json(202, {});
  }, { group: "otp" });

  router.add("POST", "/api/v1/auth/me/phone/verify", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const phone = normalisePhone(ctx.body?.phone);
    // The 409 lives here (B3-W1-3): the caller has shown they hold the handset.
    if (phoneTaken(ctx.state, user, phone)) return problem(409, "phone_in_use", "This number is used by another account");
    if (ctx.body?.code !== MOCK_OTP_CODE || !ctx.state.otpRequests.some((r) => r.phone === phone && r.purpose === "VERIFY_PHONE")) {
      return problem(400, "invalid_code", "That code is wrong or expired");
    }
    user.phone = phone;
    user.phoneVerified = true;
    user.otpVerifiedAt = Date.now();
    return ok(publicUser(user), PRIVATE);
  }, { group: "otp" });
}

/** Whether another live account already has this number as its verified phone. */
function phoneTaken(state, user, phone) {
  return state.users.some((u) => u !== user && u.enabled !== false && u.phoneVerified && u.phone === phone);
}

/** Account deletion and admin deactivation: disable, scrub, close listings (410). */
export function deactivate(state, user) {
  user.enabled = false;
  user.email = null;
  user.phone = null;
  user.fullName = null;
  for (const l of state.listings.filter((x) => x.ownerKey === user.key && x.status === "ACTIVE")) {
    l.status = "ARCHIVED";
    l.closedAt = isoNow();
    l.closedReason = "ACCOUNT_DELETED";
    releasePlacements(state, l);
  }
}
