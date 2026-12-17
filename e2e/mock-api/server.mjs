#!/usr/bin/env node
// Nivas mock API: the backlog §3 contracts (§3.1–3.17) served from fixtures,
// so the website can be built, rendered and tested without the backend.
// Node only, no dependencies.
//
//   node e2e/mock-api/server.mjs --port 9110
//   NIVAS_INTERNAL_API_BASE_URL=http://localhost:9110 NEXT_PUBLIC_API_BASE_URL=http://localhost:9110 npx next build && npx next start -p 3110
//
// Options (all optional):
//   --port <n>                 default 9110 (or MOCK_API_PORT); 0 picks a free port
//   --host <addr>              default 127.0.0.1 (loopback only: the /__ controls reset state and hand out
//                              tokens); --host 0.0.0.0 for a CI container that serves other containers
//   --edge-key <key>           the expected X-Nivas-Edge-Key (default NIVAS_INTERNAL_API_KEY); recorded as trusted/wrong/absent, never logged
//   --fixtures <file.json>     canned responses that win over the routes: {"GET /api/v1/x?y=1": {"status":200,"headers":{},"body":{}}}
//   --contract <dir|file>      contract mode: answer every API request from qa1's shared fixtures
//                              (scripts/contract/fixtures, or a `run.py --export` bundle); see lib/contract.mjs
//   --public-origin <url>      origin used in absolute image/upload URLs (default: the request's Host)
//   --scenario key=value       initial scenario switch (repeatable); see GET /__fixtures
//   --production               non-production job triggers answer 404, as with NIVAS_ENV=production
//   --order-ttl-seconds <n>    pending order expiry (default 1800)
//   --quiet                    no request log
//
// See e2e/mock-api/README.md for the fixture catalogue and the scenario switches.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createAuth } from "./lib/auth.mjs";
import { createHandler, createRouter } from "./lib/http.mjs";
import { loadContract } from "./lib/contract.mjs";
import { createState } from "./lib/state.mjs";
import { DEFAULT_LIVE_SURFACES } from "./data/billing.mjs";
import * as places from "./routes/places.mjs";
import * as listings from "./routes/listings.mjs";
import * as sitemap from "./routes/sitemap.mjs";
import * as search from "./routes/search.mjs";
import * as analytics from "./routes/analytics.mjs";
import * as leads from "./routes/leads.mjs";
import * as auth from "./routes/auth.mjs";
import * as media from "./routes/media.mjs";
import * as admin from "./routes/admin.mjs";
import * as billing from "./routes/billing.mjs";
import * as engagement from "./routes/engagement.mjs";
import * as notifications from "./routes/notifications.mjs";
import * as control from "./routes/control.mjs";

export const DEFAULT_OPTIONS = {
  port: 9110,
  host: "127.0.0.1",
  edgeKey: undefined,
  publicOrigin: undefined,
  fixtures: undefined,
  contract: undefined,
  production: false,
  quiet: false,
  scenarios: {},
  trendingMinViews: 20,
  trendingMinListings: 4,
  beaconPerMinute: 120,
  maxImages: 20,
  orderPendingTtlMs: 30 * 60 * 1000,
  imageHosts: ["images.unsplash.com", "cdn.nivas.test", "localhost", "127.0.0.1"],
  reraRequiredStates: ["KA", "MH"],
};

export function parseArgs(argv, env = process.env) {
  const options = {
    ...DEFAULT_OPTIONS,
    port: Number(env.MOCK_API_PORT ?? DEFAULT_OPTIONS.port),
    edgeKey: env.NIVAS_INTERNAL_API_KEY || undefined,
    scenarios: {},
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[i];
    };
    switch (arg) {
      case "--port": options.port = Number(next()); break;
      case "--host": options.host = next(); break;
      case "--edge-key": options.edgeKey = next(); break;
      case "--fixtures": options.fixtures = next(); break;
      case "--contract": options.contract = next(); break;
      case "--public-origin": options.publicOrigin = next().replace(/\/$/, ""); break;
      case "--production": options.production = true; break;
      case "--quiet": options.quiet = true; break;
      case "--order-ttl-seconds": options.orderPendingTtlMs = Number(next()) * 1000; break;
      case "--scenario": {
        const [key, ...rest] = next().split("=");
        options.scenarios[key] = rest.join("=");
        break;
      }
      default: throw new Error(`Unknown option ${arg}`);
    }
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) throw new Error("--port must be 0 to 65535");
  return options;
}

function loadCanned(file) {
  if (!file) return null;
  const entries = JSON.parse(readFileSync(file, "utf8"));
  return new Map(Object.entries(entries));
}

/** Starts the mock. Resolves to `{ url, port, state, close }`. */
export async function startMockApi(overrides = {}) {
  const options = { ...DEFAULT_OPTIONS, ...overrides, scenarios: { ...(overrides.scenarios ?? {}) } };
  const state = createState();
  const applyInitialScenarios = () => {
    for (const [key, value] of Object.entries(options.scenarios)) {
      if (key === "surfacesLive") {
        state.liveSurfaces = value === "default" ? [...DEFAULT_LIVE_SURFACES] : value === "all" ? state.liveSurfaces : value.split(",");
        continue;
      }
      state.scenarios[key] = value;
    }
  };
  const reset = state.reset;
  state.reset = () => {
    reset();
    applyInitialScenarios();
  };
  state.reset();

  const router = createRouter();
  const { authenticate, tokens } = createAuth(state);
  const deps = { tokens, startedAt: new Date().toISOString() };
  for (const routes of [control, places, listings, sitemap, search, analytics, leads, auth, media, admin, billing, engagement, notifications]) {
    routes.register(router, deps);
  }
  const contract = options.contract ? loadContract(options.contract) : null;
  const handler = createHandler({ router, state, options, authenticate, canned: loadCanned(options.fixtures), contract });
  const server = createServer((req, res) => {
    handler(req, res).catch((error) => {
      console.error("[mock-api] unhandled", error);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
      res.end('{"code":"internal_error"}');
    });
  });
  server.keepAliveTimeout = 5000;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, resolve);
  });
  const port = server.address().port;
  options.port = port;
  return {
    port,
    url: `http://localhost:${port}`,
    state,
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[mock-api] ${error.message}`);
    process.exit(2);
  }
  startMockApi(options).then(({ url }) => {
    const mode = options.contract ? `contract mode: qa1 fixtures from ${options.contract}` : `fixtures: GET ${url}/__fixtures`;
    console.log(`[mock-api] listening on ${url} (${mode})`);
  }, (error) => {
    console.error(`[mock-api] could not start: ${error.message}`);
    process.exit(1);
  });
  const stop = () => process.exit(0);
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
