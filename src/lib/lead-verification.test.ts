import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

import { leadCodeMessage, leadVerification } from "./lead-verification";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

describe("leadVerification", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: memoryStorage() });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the token for 30 days and then forgets it", () => {
    const start = Date.UTC(2026, 11, 1);
    leadVerification.set("tok-1", start);
    expect(leadVerification.get(start + 29 * 86_400_000)).toBe("tok-1");
    expect(leadVerification.get(start + 31 * 86_400_000)).toBeNull();
    // Forgotten for good, not just hidden.
    expect(leadVerification.get(start)).toBeNull();
  });

  it("stores only the opaque token, never a number", () => {
    leadVerification.set("tok-2");
    const raw = (window.localStorage as Storage).getItem("nivas.leadVerification") ?? "";
    expect(raw).toContain("tok-2");
    expect(raw).not.toMatch(/\+?91\d{10}/);
  });

  it("can be cleared when the server no longer accepts it", () => {
    leadVerification.set("tok-3");
    leadVerification.clear();
    expect(leadVerification.get()).toBeNull();
  });

  it("treats junk as absent", () => {
    (window.localStorage as Storage).setItem("nivas.leadVerification", "{not json");
    expect(leadVerification.get()).toBeNull();
  });
});

describe("leadCodeMessage", () => {
  const problem = (status: number, code: string) =>
    new ApiError({ status, code, detail: "Server words" });

  it("explains each failure in plain words", () => {
    expect(leadCodeMessage(problem(400, "invalid_code"))).toMatch(/didn't match/);
    expect(leadCodeMessage(problem(503, "sms_unavailable"))).toMatch(/can't send a code/);
    expect(leadCodeMessage(problem(429, "rate_limited"))).toMatch(/Too many codes/);
    expect(leadCodeMessage(new Error("boom"))).toMatch(/Something went wrong/);
  });
});
