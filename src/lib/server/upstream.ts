/**
 * The low-level pieces of a server-side API call, shared by `api.ts` (pages,
 * route handlers) and the proxy (`src/proxy.ts`), which can't import a
 * `server-only` module. Nothing here is useful in a browser: the edge key is a
 * server runtime variable and is undefined in any client bundle.
 */

/** The slug grammar of every city, locality and listing slug (§3.0.1). */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Server variables a production server must have (tech-design §7.5). */
export const REQUIRED_PRODUCTION_VARIABLES = ["NIVAS_INTERNAL_API_BASE_URL", "NIVAS_INTERNAL_API_KEY"] as const;

/** Thrown when production runs without a required server variable. */
export class ServerConfigError extends Error {
  constructor(readonly variables: readonly string[]) {
    // Names only, never values.
    super(`NIVAS_ENV=production but ${variables.join(" and ")} ${variables.length > 1 ? "are" : "is"} not set`);
    this.name = "ServerConfigError";
  }
}

let reportedConfigError = false;

/**
 * In production an unset API base would silently mean localhost, and an unset
 * edge key would get every crawl rate-limited per IP. Refuse instead: the call
 * fails (a 500 page, never a wrong 200) and one error line names the variable.
 */
export function assertServerEnv(env: Readonly<Record<string, string | undefined>> = process.env): void {
  if ((env.NIVAS_ENV ?? "").trim().toLowerCase() !== "production") return;
  const missing = REQUIRED_PRODUCTION_VARIABLES.filter((name) => !(env[name] ?? "").trim());
  if (missing.length === 0) return;
  const error = new ServerConfigError(missing);
  if (!reportedConfigError) {
    reportedConfigError = true;
    console.error(`[server] ${error.message}`);
  }
  throw error;
}

/** Runtime, server only. Read per call so tests and `next start` can set it late. */
export function apiBaseUrl(): string {
  assertServerEnv();
  return (process.env.NIVAS_INTERNAL_API_BASE_URL ?? "http://localhost:8080").replace(/\/+$/, "");
}

/** The header the proxy adds to every request it lets through, and pages read back. */
export const REQUEST_ID_HEADER = "x-request-id";

// Letters, digits and - _ . : only, at most 128 characters, so a client-sent id
// can never inject anything into a header or a log line.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

/** A safe request id from incoming headers, or undefined. */
export function requestIdFrom(headers: Pick<Headers, "get"> | null | undefined): string | undefined {
  const value = headers?.get(REQUEST_ID_HEADER)?.trim();
  return value && REQUEST_ID_PATTERN.test(value) ? value : undefined;
}

/** The incoming id when it is safe, else a new one. */
export function ensureRequestId(headers: Pick<Headers, "get"> | null | undefined): string {
  return requestIdFrom(headers) ?? crypto.randomUUID();
}

/**
 * Headers for an anonymous server-side call: the trusted edge key (§3.0.1) and
 * the request id. Never `Authorization`, cookies or `X-Viewer-Id`.
 *
 * Next's data cache keys a fetch on its headers, so a per-request id would turn
 * every cached read into a miss: pass `requestId` only for uncached reads
 * (`serverGet` does this for you).
 */
export function edgeHeaders(requestId?: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const key = process.env.NIVAS_INTERNAL_API_KEY;
  if (key) headers["X-Nivas-Edge-Key"] = key;
  if (requestId && REQUEST_ID_PATTERN.test(requestId)) headers["X-Request-Id"] = requestId;
  return headers;
}

/** A failed upstream read that must not become a 200 page. */
export class UpstreamError extends Error {
  readonly status: number | null;
  readonly path: string;

  constructor(path: string, status: number | null, cause?: unknown) {
    // Path and status only: upstream bodies are never logged (tech-design §7.4).
    super(status === null ? `Upstream ${path} failed` : `Upstream ${path} answered ${status}`, {
      cause,
    });
    this.name = "UpstreamError";
    this.status = status;
    this.path = path;
  }
}
