// Small pure helpers shared by the mock API: ids, slugs, refs, dates and
// signed tokens. Nothing here touches server state.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** A listing ref (backlog §3.0.1): 8 chars of Crockford-style base32, no i, l, o, u. */
export const REF_PATTERN = /^[0-9abcdefghjkmnpqrstvwxyz]{8}$/;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A stable UUID derived from a seed, so fixture ids never change between runs. */
export function uuidFrom(seed) {
  const hex = createHash("sha1").update(`nivas-mock:${seed}`).digest("hex");
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

let counter = 0;
/** A fresh id for something created at run time (orders, leads, uploads). */
export function newId(kind) {
  counter += 1;
  return uuidFrom(`${kind}:${Date.now()}:${counter}:${Math.random()}`);
}

const REF_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
/** A fresh ref for a listing created at run time. */
export function newRef() {
  let ref = "";
  for (let i = 0; i < 8; i += 1) ref += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
  return ref;
}

const TYPE_WORDS = {
  APARTMENT: "apartment",
  INDEPENDENT_HOUSE: "independent-house",
  VILLA: "villa",
  PENTHOUSE: "penthouse",
  STUDIO: "studio-apartment",
  PLOT: "residential-plot",
  OFFICE: "office-space",
  SHOP: "shop",
};
const NO_BHK = new Set(["STUDIO", "PLOT", "OFFICE", "SHOP"]);

/**
 * The computed listing slug (backlog §3.2):
 * `{bhk}-bhk-{type}-for-{rent|sale}-in-{localityUrlSlug}-{citySlug}`, at most
 * 80 characters, cut at a hyphen.
 */
export function listingSlug({ bedrooms, propertyType, listingType, localityUrlSlug, citySlug }) {
  const parts = [];
  if (!NO_BHK.has(propertyType) && bedrooms && bedrooms > 0) parts.push(`${bedrooms}-bhk`);
  parts.push(TYPE_WORDS[propertyType]);
  parts.push(`for-${listingType === "RENT" ? "rent" : "sale"}`);
  parts.push("in");
  if (localityUrlSlug) parts.push(localityUrlSlug);
  parts.push(citySlug);
  let slug = parts.join("-");
  if (slug.length > 80) {
    slug = slug.slice(0, 80);
    slug = slug.slice(0, slug.lastIndexOf("-"));
  }
  return slug;
}

/** "Hauz Khas" -> "hauz-khas". */
export function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function httpDate(iso) {
  return new Date(iso).toUTCString();
}

export function isoNow() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** The IST calendar day of an instant, as YYYY-MM-DD. */
export function istDay(date = new Date()) {
  return new Date(date.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

export function addDays(isoDay, days) {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function round(value, places) {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

// -- signed tokens (backlog §3.0.3) -------------------------------------------

/**
 * Token secrets: the backend's environment variables when set, else the
 * nivas-commons development defaults (DEC-21), so tokens minted by the backend
 * dev stack or by qa1's contract checks verify here too. Never real secrets.
 */
const SECRET_ENV = {
  promo: "NIVAS_PROMOTION_TOKEN_SECRET",
  unsub: "NIVAS_UNSUBSCRIBE_TOKEN_SECRET",
  smscb: "NIVAS_SMS_CALLBACK_SECRET",
  leadverify: "NIVAS_LEAD_VERIFY_SECRET",
};
export const MOCK_SECRETS = Object.fromEntries(Object.entries(SECRET_ENV).map(([purpose, env]) =>
  [purpose, process.env[env] || `dev-only-${purpose}-token-secret-change-me-0123456789`]));

const b64url = (buf) => Buffer.from(buf).toString("base64url");

/** `v1.<b64url(payload JSON)>.<b64url(HMAC-SHA256(secret, "v1." + payload))>` */
export function signToken(purpose, claims, ttlSeconds, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payload = b64url(JSON.stringify({ u: purpose, ...claims, iat: nowSeconds, exp: nowSeconds + ttlSeconds }));
  const mac = createHmac("sha256", MOCK_SECRETS[purpose]).update(`v1.${payload}`).digest();
  return `v1.${payload}.${b64url(mac)}`;
}

/** The claims of a valid, unexpired token for `purpose`, else null. */
export function verifyToken(purpose, token, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  if (!MOCK_SECRETS[purpose]) return null;
  // Compared against the canonical base64url spelling, so each token has one valid string (DEC-21).
  const expected = Buffer.from(b64url(createHmac("sha256", MOCK_SECRETS[purpose]).update(`v1.${parts[1]}`).digest()));
  const given = Buffer.from(parts[2]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (claims.u !== purpose || typeof claims.exp !== "number" || claims.exp <= nowSeconds) return null;
  return claims;
}

/** Claims of a token whatever its expiry (to tell "expired" from "forged"). */
export function verifyTokenIgnoringExpiry(purpose, token) {
  return verifyToken(purpose, token, 0);
}

// -- GSTIN (T-26) -------------------------------------------------------------

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Format plus the standard mod-36 check character. */
export function isValidGstin(gstin) {
  if (typeof gstin !== "string" || !GSTIN_PATTERN.test(gstin)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = GSTIN_CHARS.indexOf(gstin[i]);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  const check = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[check] === gstin[14];
}

/**
 * Razorpay-style checkout signature: hex HMAC-SHA256 of "orderId|paymentId",
 * keyed with NIVAS_RAZORPAY_KEY_SECRET or the dev-only value of DEC-29.
 */
export const MOCK_GATEWAY_KEY_SECRET = process.env.NIVAS_RAZORPAY_KEY_SECRET || "dev-only-razorpay-key-secret-change-me";
export function checkoutSignature(gatewayOrderId, gatewayPaymentId) {
  return createHmac("sha256", MOCK_GATEWAY_KEY_SECRET).update(`${gatewayOrderId}|${gatewayPaymentId}`).digest("hex");
}
