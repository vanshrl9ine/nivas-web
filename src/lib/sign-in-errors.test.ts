import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import { signInErrorMessage } from "@/lib/sign-in-errors";

const unauthorized = new ApiError({
  status: 401,
  detail: "Authentication is required",
  code: "unauthenticated",
});

describe("signInErrorMessage", () => {
  it("rewords the generic 401 for each sign-in method", () => {
    expect(signInErrorMessage(unauthorized, "password")).toBe("Invalid email or password.");
    expect(signInErrorMessage(unauthorized, "otp")).toBe("That code is wrong or has expired.");
  });

  it("shows the backend's own reason for a refused sign-in", () => {
    const refused = new ApiError({
      status: 401,
      detail: "This account has been disabled",
      code: "invalid_credentials",
    });
    expect(signInErrorMessage(refused, "password")).toBe("This account has been disabled");
  });

  it("keeps rate-limit and validation messages as the API sent them", () => {
    const limited = new ApiError({ status: 429, detail: "Slow down", code: "rate_limited" }, 30);
    expect(signInErrorMessage(limited, "otp")).toBe("Too many requests. Try again in 30 seconds.");

    const invalid = new ApiError({
      status: 400,
      code: "validation_failed",
      errors: [{ field: "code", message: "The code is 6 digits" }],
    });
    expect(signInErrorMessage(invalid, "otp")).toBe("Code: The code is 6 digits");
  });

  it("falls back for anything that is not an API error", () => {
    expect(signInErrorMessage(new Error("boom"), "password")).toBe("Could not sign in");
  });
});
