import type { APIRequestContext, APIResponse } from "@playwright/test";

import { API_URL } from "../env";
import { ACCOUNTS, type AccountKey } from "./accounts";

/**
 * Typed helpers over the API the website talks to (the mock API or a gateway).
 * Setup goes through here; assertions go through the website (test-strategy §2.4).
 */

export interface RequestOptions {
  /** Sign the request as this account. */
  as?: AccountKey;
  /** Or with this access token (an account the run created, see `signIn`). */
  bearer?: string;
  headers?: Record<string, string>;
  /** Extra query parameters. */
  params?: Record<string, string | number | boolean>;
}

export class ApiError extends Error {
  constructor(
    readonly method: string,
    readonly path: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(`${method} ${path} → ${status}: ${body.slice(0, 300)}`);
  }
}

export class Api {
  private readonly tokens = new Map<AccountKey, string>();
  private mockFlag: boolean | null = null;

  constructor(readonly request: APIRequestContext) {}

  /** True when the API is qa2's mock (it answers `GET /__fixtures`). */
  async isMock(): Promise<boolean> {
    if (this.mockFlag === null) {
      try {
        const res = await this.request.get(`${API_URL}/__fixtures`, { timeout: 5000 });
        this.mockFlag = res.ok() && (res.headers()["content-type"] ?? "").includes("json");
      } catch {
        this.mockFlag = false;
      }
    }
    return this.mockFlag;
  }

  /** An access token for the account: the mock's fixed tokens, else a password sign-in. */
  async token(as: AccountKey): Promise<string> {
    const cached = this.tokens.get(as);
    if (cached) return cached;
    let token: string;
    if (await this.isMock()) {
      token = `mock-access.${as}`;
    } else {
      const account = ACCOUNTS[as];
      if (!account.email) throw new Error(`account ${as} has no email: create it in the test (phone sign-in)`);
      const body = await this.json<{ accessToken: string }>("POST", "/auth/login", {
        data: { email: account.email, password: account.password },
      });
      token = body.accessToken;
    }
    this.tokens.set(as, token);
    return token;
  }

  private url(path: string): string {
    if (/^https?:\/\//.test(path)) return path;
    return path.startsWith("/api/") || path.startsWith("/__") ? `${API_URL}${path}` : `${API_URL}/api/v1${path}`;
  }

  /** An access token for any email account (password sign-in, on the mock as on a gateway). */
  async signIn(email: string, password: string): Promise<string> {
    const body = await this.post<{ accessToken: string }>("/auth/login", { email, password });
    return body.accessToken;
  }

  /** A raw request; `path` is under `/api/v1` unless it starts with `/api/` or `/__`. */
  async fetch(
    method: string,
    path: string,
    opts: RequestOptions & { data?: unknown; maxRedirects?: number } = {},
  ): Promise<APIResponse> {
    const headers: Record<string, string> = { ...opts.headers };
    if (opts.as) headers.Authorization = `Bearer ${await this.token(opts.as)}`;
    else if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
    return this.request.fetch(this.url(path), {
      method,
      headers,
      params: opts.params,
      data: opts.data,
      maxRedirects: opts.maxRedirects ?? 0,
      failOnStatusCode: false,
    });
  }

  /** The JSON body of a 2xx response; anything else throws `ApiError` with the body. */
  async json<T>(method: string, path: string, opts: RequestOptions & { data?: unknown } = {}): Promise<T> {
    const res = await this.fetch(method, path, opts);
    const text = await res.text();
    if (!res.ok()) throw new ApiError(method, path, res.status(), text);
    return (text ? JSON.parse(text) : null) as T;
  }

  get<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    return this.json<T>("GET", path, opts);
  }

  post<T>(path: string, data?: unknown, opts: RequestOptions = {}): Promise<T> {
    return this.json<T>("POST", path, { ...opts, data });
  }
}

/** Controls of qa2's mock API (`/__*`). Every call fails on a real gateway. */
export class MockControl {
  constructor(private readonly api: Api) {}

  private async requireMock(): Promise<void> {
    if (!(await this.api.isMock())) {
      throw new Error(`${API_URL} is not the mock API: this test needs its controls (/__scenario, /__recorded)`);
    }
  }

  async fixtures<T = MockFixtures>(): Promise<T> {
    await this.requireMock();
    return this.api.get<T>("/__fixtures");
  }

  /** Sets scenario switches (`{"similar": "slow-then-500"}`); `null` clears a key. */
  async scenario(switches: Record<string, string | null>): Promise<void> {
    await this.requireMock();
    await this.api.post("/__scenario", switches);
  }

  async recorded<T = Record<string, unknown>>(kind: string, since?: string): Promise<T[]> {
    await this.requireMock();
    const params: Record<string, string> = { kind };
    if (since) params.since = since;
    const body = await this.api.get<{ items?: T[] } | T[]>("/__recorded", { params });
    return Array.isArray(body) ? body : (body?.items ?? []);
  }

  async patchListing(ref: string, patch: Record<string, unknown>): Promise<void> {
    await this.requireMock();
    await this.api.json("PATCH", `/__listings/${ref}`, { data: patch });
  }

  /** Moves a placement's start earlier (`PATCH /__placements/<id>`): a boost bought days ago. */
  async patchPlacement(id: string, patch: { startsOn: string }): Promise<void> {
    await this.requireMock();
    await this.api.json("PATCH", `/__placements/${id}`, { data: patch });
  }

  /** Sets an account's profile free text with no checks (`PATCH /__users/<key or id>`): a hostile seller name. */
  async patchUser(who: string, patch: Record<string, unknown>): Promise<void> {
    await this.requireMock();
    await this.api.json("PATCH", `/__users/${who}`, { data: patch });
  }
}

/** The parts of `GET /__fixtures` the suites read. */
export interface MockFixtures {
  named: Record<string, { ref: string; id: string; slug: string; status: string; path: string }>;
  listings: Array<{
    ref: string;
    id: string;
    slug: string;
    status: string;
    path: string;
    citySlug: string;
    localitySlug: string | null;
    listingType: "RENT" | "SALE";
    propertyType: string;
    bedrooms: number | null;
    ownerKey: string;
  }>;
  cities: Array<{ slug: string; name: string; state: string; active: boolean }>;
  localities: Array<{ slug: string; urlSlug: string; name: string; citySlug: string }>;
}
