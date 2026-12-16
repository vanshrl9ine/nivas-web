/**
 * LOCAL STUB, written by fe1 in FE1-00 so `next.config.ts` compiles in wave 0.
 * fe2 owns this file (FE2-00 stub, FE2-01 real headers and CSP). At
 * integration, take fe2's version and drop this one.
 *
 * Contract (backlog §1.4): `securityHeaders(env): Header[]`, called from
 * `next.config.ts` `headers()` for every path as `securityHeaders(process.env)`.
 * Returns no headers yet, so no response changes.
 */
export interface Header {
  key: string;
  value: string;
}

export function securityHeaders(env: Record<string, string | undefined> = process.env): Header[] {
  void env;
  return [];
}
