// Shared helpers for the mock API's own tests (node --test).
import { after, before } from "node:test";
import { startMockApi } from "../server.mjs";

/** Starts a private mock on a free port for the calling test file. */
export function startTestMock(options = {}) {
  const ctx = { url: "", state: null };
  let mock;
  before(async () => {
    mock = await startMockApi({ port: 0, quiet: true, ...options });
    ctx.url = mock.url;
    ctx.state = mock.state;
  });
  after(async () => {
    await mock.close();
  });

  /** fetch with JSON in and out; `as` signs in as a fixture account key. */
  ctx.api = async (path, { method = "GET", body, as, headers = {}, form } = {}) => {
    const h = { ...headers };
    if (as) h.Authorization = `Bearer mock-access.${as}`;
    let payload;
    if (form) {
      h["Content-Type"] = "application/x-www-form-urlencoded";
      payload = new URLSearchParams(form).toString();
    } else if (body !== undefined) {
      h["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(ctx.url + path, { method, headers: h, body: payload, redirect: "manual" });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, json, text };
  };
  ctx.scenario = (switches) => ctx.api("/__scenario", { method: "POST", body: switches });
  ctx.reset = () => ctx.api("/__reset", { method: "POST" });
  ctx.recorded = async (kind) => (await ctx.api(`/__recorded${kind ? `?kind=${kind}` : ""}`)).json;
  return ctx;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
