import { ApiError } from "@/lib/api/client";

/**
 * The sentence to show when signing in fails.
 *
 * A refused password or code comes back as a 401 with code
 * `invalid_credentials` and the backend's own reason, which is shown as sent.
 * Any other 401 (an older backend sent the generic "Authentication is
 * required", which reads as if the user forgot to sign in) is reworded. The
 * wording stays deliberately vague about which half was wrong, as the backend
 * intends: "unknown email" would confirm who has an account.
 */
export function signInErrorMessage(caught: unknown, method: "password" | "otp"): string {
  if (!(caught instanceof ApiError)) return "Could not sign in";
  if (caught.isUnauthorized && caught.code === "invalid_credentials") {
    return caught.userMessage;
  }
  if (caught.isUnauthorized) {
    return method === "password"
      ? "Invalid email or password."
      : "That code is wrong or has expired.";
  }
  return caught.userMessage;
}
