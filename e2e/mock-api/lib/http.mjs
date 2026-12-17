// A tiny router plus the response conventions of the Nivas gateway
// (backlog §3.0.1): JSON, problem+json errors with a stable `code`,
// `X-Robots-Tag: noindex` on everything, ETag/304 where the contract lists an
// ETag, CORS for the browser, and the scenario switches from POST /__scenario.
import { answerFromContract } from "./contract.mjs";

/** Response helpers. Handlers return one of these. */
export const json = (status, body, headers = {}) => ({ status, body, headers });
export const ok = (body, headers = {}) => json(200, body, headers);
export const empty = (status = 204, headers = {}) => ({ status, body: undefined, headers });
export const raw = (status, buffer, contentType, headers = {}) => ({ status, raw: buffer, headers: { "Content-Type": contentType, ...headers } });

const TITLES = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 410: "Gone",
  413: "Payload Too Large", 422: "Unprocessable Entity", 429: "Too Many Requests", 500: "Internal Server Error", 503: "Service Unavailable" };

/** An application/problem+json error with the stable `code` the web branches on. */
export function problem(status, code, detail, extra = {}, headers = {}) {
  return {
    status,
    problem: true,
    body: {
      type: "about:blank",
      title: TITLES[status] ?? "Error",
      status,
      detail: detail ?? code,
      code,
      timestamp: new Date().toISOString(),
      ...extra,
    },
    headers,
  };
}

export const fieldErrors = (errors, detail = "Some fields need attention") =>
  problem(400, "validation_failed", detail, { errors });

export const PUBLIC = (maxAge, extra = "") => ({ "Cache-Control": `public, max-age=${maxAge}${extra}` });
export const PRIVATE = { "Cache-Control": "private, no-store" };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createRouter() {
  const routes = [];
  const add = (method, pattern, handler, opts = {}) => {
    const keys = [];
    const regex = new RegExp(
      "^" +
        pattern
          .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
          .replace(/:([A-Za-z]+)/g, (_, key) => {
            keys.push(key);
            return "([^/]+)";
          })
          .replace(/\*/g, ".*") +
        "$",
    );
    routes.push({ method, pattern, regex, keys, handler, group: opts.group ?? null });
  };
  const match = (method, path) => {
    let pathMatched = false;
    for (const route of routes) {
      const m = route.regex.exec(path);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method && !(method === "HEAD" && route.method === "GET")) continue;
      const params = {};
      route.keys.forEach((key, i) => {
        params[key] = decodeURIComponent(m[i + 1]);
      });
      return { route, params };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  };
  return { add, match, routes };
}

/**
 * The scenario mode for `key`, or null. A value may be scoped with "@text":
 * it applies only when the request path and query contain that text.
 */
export function scenarioFor(state, key, pathAndQuery) {
  const value = state.scenarios[key];
  if (!value) return null;
  const at = value.indexOf("@");
  if (at === -1) return value;
  return pathAndQuery.includes(value.slice(at + 1)) ? value.slice(0, at) : null;
}

/** Generic failure modes any route group accepts. Returns a response, "drop", or null. */
async function applyGenericScenario(mode) {
  if (!mode) return null;
  const slow = /^slow(?::(\d+))?$/.exec(mode);
  if (slow) {
    await sleep(Number(slow[1] ?? 2000));
    return null;
  }
  if (mode === "timeout") {
    await sleep(10000);
    return null;
  }
  if (mode === "500" || mode === "slow-then-500") {
    if (mode === "slow-then-500") await sleep(2000);
    return problem(500, "internal_error", "Simulated failure");
  }
  if (mode === "503") return problem(503, "temporarily_unavailable", "Simulated outage");
  if (mode === "down") return "drop";
  return null;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key, X-Viewer-Id, X-Request-Id, X-Nivas-Edge-Key",
  "Access-Control-Expose-Headers": "Retry-After, ETag, Last-Modified, Location, Content-Disposition",
  "Access-Control-Max-Age": "600",
};

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
    });
    req.on("end", () => resolve({ buffer: Buffer.concat(chunks), size, tooLarge: size > limit }));
    req.on("error", reject);
  });
}

function parseBody(buffer, contentType) {
  if (buffer.length === 0) return undefined;
  const text = buffer.toString("utf8");
  if ((contentType ?? "").includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  try {
    return JSON.parse(text);
  } catch {
    return { __invalidJson: true };
  }
}

/**
 * Builds the request handler. `deps` carries state, options and auth; the
 * router holds the routes registered by routes/*.mjs.
 */
export function createHandler({ router, state, options, authenticate, canned, contract }) {
  return async function handle(req, res) {
    const started = Date.now();
    const url = new URL(req.url, "http://mock.local");
    const path = url.pathname;
    const pathAndQuery = path + url.search;
    const origin = options.publicOrigin ?? `http://${req.headers.host ?? `localhost:${options.port}`}`;
    const corsOrigin = req.headers.origin ?? "*";

    const send = (status, headers, payload) => {
      const all = { "X-Robots-Tag": "noindex", "Access-Control-Allow-Origin": corsOrigin, Vary: "Origin", ...CORS_HEADERS, ...headers };
      res.writeHead(status, all);
      res.end(req.method === "HEAD" ? undefined : payload);
    };

    if (req.method === "OPTIONS") {
      send(204, {});
      return;
    }

    const edgeHeader = req.headers["x-nivas-edge-key"];
    let edgeKey = "absent";
    if (edgeHeader !== undefined) {
      if (!options.edgeKey) edgeKey = "present";
      else edgeKey = edgeHeader === options.edgeKey ? "trusted" : "wrong";
    }
    const isControl = path.startsWith("/__");
    if (!isControl || options.recordControl) {
      // Never the key's value, only whether it was there and right (§3.0.1).
      state.record("request", {
        method: req.method,
        path,
        query: url.search,
        edgeKey,
        hasAuthorization: Boolean(req.headers.authorization),
        hasCookie: Boolean(req.headers.cookie),
        hasViewerId: Boolean(req.headers["x-viewer-id"]),
        userAgent: req.headers["user-agent"] ?? null,
      });
    }

    const limit = path.startsWith("/__upload/") ? 50 * 1024 * 1024 : 1024 * 1024;
    const { buffer, size, tooLarge } = await readBody(req, limit);

    if (contract && !isControl) {
      // Contract mode: qa1's fixtures, served unchanged (lib/contract.mjs).
      const answer = answerFromContract(contract, {
        method: req.method, path, searchParams: url.searchParams, headers: req.headers, rawBody: buffer, edgeKey: options.edgeKey,
      });
      const payload = answer.body === undefined ? undefined : typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body);
      send(answer.status, answer.headers, payload);
      logLine(options, req, answer.status, started);
      return;
    }

    const cannedResponse = canned?.get(`${req.method} ${pathAndQuery}`) ?? canned?.get(`${req.method} ${path}`);
    let result;
    if (cannedResponse) {
      result = { status: cannedResponse.status ?? 200, body: cannedResponse.body, headers: cannedResponse.headers ?? {} };
    } else {
      const found = router.match(req.method, path);
      if (!found) {
        result = problem(404, "not_found", `No route for ${req.method} ${path}`);
      } else if (found.methodNotAllowed) {
        result = problem(405, "method_not_allowed", `${req.method} is not supported on ${path}`);
      } else {
        const { route, params } = found;
        const mode = route.group ? scenarioFor(state, route.group, pathAndQuery) : null;
        const generic = await applyGenericScenario(mode);
        if (generic === "drop") {
          req.socket.destroy();
          return;
        }
        if (generic) {
          result = generic;
        } else {
          const auth = authenticate(req.headers.authorization);
          const ctx = {
            req, url, path, params, query: url.searchParams, origin, mode, state, options, edgeKey,
            headers: req.headers, user: auth.user, authError: auth.error, rawBody: buffer, bodySize: size,
            body: tooLarge ? undefined : parseBody(buffer, req.headers["content-type"]),
            tooLarge,
          };
          try {
            result = await route.handler(ctx);
          } catch (error) {
            console.error(`[mock-api] ${req.method} ${path} failed:`, error);
            result = problem(500, "internal_error", String(error?.message ?? error));
          }
        }
      }
    }

    const headers = { ...(result.headers ?? {}) };
    const etag = headers.ETag;
    if (etag && req.headers["if-none-match"] && req.headers["if-none-match"].split(/\s*,\s*/).includes(etag) && result.status === 200) {
      send(304, headers, undefined);
      logLine(options, req, 304, started);
      return;
    }
    if (result.raw !== undefined) {
      send(result.status, headers, result.raw);
    } else if (result.body === undefined) {
      send(result.status, headers, undefined);
    } else {
      const text = JSON.stringify(result.body).replaceAll('"@origin/', `"${origin}/`);
      headers["Content-Type"] = result.problem ? "application/problem+json" : "application/json";
      send(result.status, headers, text);
    }
    logLine(options, req, result.status, started);
  };
}

function logLine(options, req, status, started) {
  if (options.quiet) return;
  console.log(`[mock-api] ${req.method} ${req.url} -> ${status} (${Date.now() - started} ms)`);
}
