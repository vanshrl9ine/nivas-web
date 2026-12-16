import type { FieldError, ProblemDetail, PublishWarning, TokenResponse } from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

const ACCESS_TOKEN_KEY = "nivas.accessToken";
const REFRESH_TOKEN_KEY = "nivas.refreshToken";

/**
 * An error carrying the API's problem detail.
 *
 * The backend returns a stable `code` on every error specifically so clients do
 * not have to pattern-match on message text, so that is what callers branch on.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: FieldError[];
  /** Set on `422 publish_warning`: what the seller must confirm to publish anyway. */
  readonly warnings: PublishWarning[];
  readonly retryAfterSeconds: number | null;

  constructor(problem: ProblemDetail, retryAfterSeconds: number | null = null) {
    super(problem.detail ?? problem.title ?? "Something went wrong");
    this.name = "ApiError";
    this.status = problem.status;
    this.code = problem.code ?? "unknown";
    this.fieldErrors = problem.errors ?? [];
    this.warnings = problem.warnings ?? [];
    this.retryAfterSeconds = retryAfterSeconds;
  }

  get isUnauthorized() {
    return this.status === 401;
  }

  get isRateLimited() {
    return this.status === 429;
  }

  /**
   * The stored session is dead and the user has already been told so, once,
   * by the auth context. Callers should not toast this error again.
   */
  get isSessionExpired() {
    return this.code === SESSION_EXPIRED;
  }

  /** A single sentence suitable for a toast. */
  get userMessage() {
    if (this.isRateLimited && this.retryAfterSeconds) {
      return `Too many requests. Try again in ${formatRetryAfter(this.retryAfterSeconds)}.`;
    }
    if (this.fieldErrors.length > 0) {
      return formatFieldErrors(this.fieldErrors);
    }
    return this.message;
  }
}

export const SESSION_EXPIRED = "session_expired";
export const SESSION_EXPIRED_MESSAGE = "Your session expired. Please sign in again.";

/** "45 seconds", "23 minutes", "2 hours" — never "1371s". Rounded up. */
export function formatRetryAfter(seconds: number): string {
  const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;
  if (seconds < 60) return plural(Math.max(1, Math.ceil(seconds)), "second");
  if (seconds < 3600) return plural(Math.ceil(seconds / 60), "minute");
  return plural(Math.ceil(seconds / 3600), "hour");
}

/**
 * Validation errors as one readable line: each field once, under a readable
 * name ("Title: …; Price: …"), rather than raw keys with a field repeated per
 * violated constraint.
 */
export function formatFieldErrors(errors: { field: string; message: string }[]): string {
  const byField = new Map<string, string>();
  for (const { field, message } of errors) {
    if (!byField.has(field)) byField.set(field, message);
  }
  return Array.from(byField, ([field, message]) => `${fieldLabel(field)}: ${message}`).join("; ");
}

function fieldLabel(field: string): string {
  // "images[0].url" -> "images url"; "carpetAreaSqft" -> "Carpet area sqft"
  const words = field
    .replace(/\[\d+\]/g, "")
    .replace(/\./g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// -- token storage -----------------------------------------------------------
//
// localStorage rather than a cookie because the API is a separate origin and
// authenticates with a bearer header, not a session cookie. The tradeoff is
// real: localStorage is readable by any script on the page, so an XSS becomes a
// token theft. A production deployment should put the API behind the same origin
// and move the refresh token to an httpOnly cookie.

export const tokenStore = {
  getAccessToken(): string | null {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  },
  getRefreshToken(): string | null {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(REFRESH_TOKEN_KEY);
  },
  save(tokens: Pick<TokenResponse, "accessToken" | "refreshToken">) {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    window.localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  },
  clear() {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  },
};

// -- anonymous viewer id ------------------------------------------------------

const VIEWER_ID_KEY = "nivas.viewerId";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A random id for this browser, sent as `X-Viewer-Id`.
 *
 * Signed-out "recently viewed" used to be keyed by IP and User-Agent, so
 * everyone behind one office or carrier NAT with the same browser shared a
 * trail (PM-20 / WEB-7). A random first-party id keeps each browser's own. It
 * identifies nothing beyond this browser and is not sent to analytics.
 */
export function viewerId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(VIEWER_ID_KEY);
    if (stored && UUID_PATTERN.test(stored)) return stored;
    const created = randomUuid();
    window.localStorage.setItem(VIEWER_ID_KEY, created);
    return created;
  } catch {
    // Storage blocked: no id, and the backend falls back to its old key.
    return null;
  }
}

export function randomUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // randomUUID needs a secure context; getRandomValues does not.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// -- refresh -----------------------------------------------------------------

/**
 * In-flight refresh, shared across callers.
 *
 * Without this, a page that fires four requests on mount with an expired token
 * would kick off four refreshes. Since the backend *rotates* refresh tokens, the
 * first would succeed and the rest would present an already-revoked token and
 * fail — logging the user out on nothing more than a page load.
 */
let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = tokenStore.getRefreshToken();
  if (!refreshToken) {
    tokenStore.clear();
    onSessionExpired();
    return null;
  }

  const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    tokenStore.clear();
    // Here, not in each waiting caller: every request that hit the 401 shares
    // this one refresh, and the user should hear about it once, not once per
    // request.
    onSessionExpired();
    return null;
  }

  const tokens = (await response.json()) as TokenResponse;
  tokenStore.save(tokens);
  return tokens.accessToken;
}

function refreshOnce(): Promise<string | null> {
  refreshInFlight ??= refreshAccessToken().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

/** Notifies the auth context when a session ends because a refresh failed. */
type SessionExpiredHandler = () => void;
let onSessionExpired: SessionExpiredHandler = () => {};

export function setSessionExpiredHandler(handler: SessionExpiredHandler) {
  onSessionExpired = handler;
}

// -- request -----------------------------------------------------------------

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** Skip the Authorization header even when a token is present. */
  anonymous?: boolean;
  /**
   * Public, but personalised when signed in (a listing view feeds "recently
   * viewed"). If the stored session turns out to be dead, the request is
   * replayed without a token instead of failing a page anyone may see.
   */
  optionalAuth?: boolean;
  /** Internal: prevents a refresh loop. */
  isRetry?: boolean;
}

async function toApiError(response: Response): Promise<ApiError> {
  const retryAfterHeader = response.headers.get("Retry-After");
  const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;

  let problem: ProblemDetail;
  try {
    problem = (await response.json()) as ProblemDetail;
  } catch {
    // A gateway error or a dropped connection has no JSON body.
    problem = {
      status: response.status,
      title: response.statusText,
      detail:
        response.status === 0 || response.status >= 500
          ? "The server is unreachable. Is the API running on " + API_BASE_URL + "?"
          : response.statusText,
    };
  }
  return new ApiError({ ...problem, status: problem.status || response.status }, retryAfter);
}

/**
 * Sends a request with the bearer token, refreshing once on a 401, and throws
 * an ApiError for anything that is not a 2xx. Callers decide how to read the
 * body — almost always JSON, but the lead export is a file.
 */
async function send(path: string, options: RequestOptions = {}): Promise<Response> {
  const { body, anonymous, optionalAuth, isRetry, headers, ...rest } = options;

  const requestHeaders = new Headers(headers);
  if (body !== undefined) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const viewer = viewerId();
  if (viewer) requestHeaders.set("X-Viewer-Id", viewer);

  const accessToken = anonymous ? null : tokenStore.getAccessToken();
  if (accessToken) {
    requestHeaders.set("Authorization", `Bearer ${accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError({
      status: 503,
      title: "Network error",
      detail: `Could not reach the API at ${API_BASE_URL}. Is it running?`,
      code: "network_error",
    });
  }

  // Access tokens live 15 minutes, so a 401 mid-session is routine rather than
  // exceptional. Refresh once and replay; only give up if that also fails.
  if (response.status === 401 && accessToken && !isRetry) {
    const refreshed = await refreshOnce();
    if (refreshed) {
      return send(path, { ...options, isRetry: true });
    }
    if (optionalAuth) {
      return send(path, { ...options, anonymous: true });
    }
    throw new ApiError({
      status: 401,
      title: "Session expired",
      detail: SESSION_EXPIRED_MESSAGE,
      code: SESSION_EXPIRED,
    });
  }

  if (!response.ok) {
    throw await toApiError(response);
  }
  return response;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options);
  if (response.status === 204) {
    return undefined as T;
  }
  // Several endpoints answer 200 or 202 with no body at all.
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export interface DownloadedFile {
  blob: Blob;
  /** Null when the server sent none, or CORS hid the header from script. */
  contentDisposition: string | null;
}

/**
 * Fetches a file that needs the bearer token.
 *
 * A plain `<a href>` cannot carry an Authorization header, so an authenticated
 * download has to go through fetch and be handed to the browser as a blob.
 */
export async function apiFetchBlob(path: string, options: RequestOptions = {}): Promise<DownloadedFile> {
  const response = await send(path, options);
  return {
    blob: await response.blob(),
    contentDisposition: response.headers.get("Content-Disposition"),
  };
}

/**
 * Builds a query string from search criteria.
 *
 * Repeats the key for array values (`amenities=PARKING&amenities=LIFT`) because
 * that is what Spring binds a `List<T>` request parameter from. Undefined, null
 * and empty values are dropped so the URL stays legible and shareable.
 */
export function toQueryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;

    if (Array.isArray(value)) {
      value
        .filter((item) => item !== undefined && item !== null && item !== "")
        .forEach((item) => search.append(key, String(item)));
    } else {
      search.append(key, String(value));
    }
  }

  return search.toString();
}
