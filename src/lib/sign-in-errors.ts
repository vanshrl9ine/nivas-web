import { ApiError } from "@/lib/api/client";

/**
 * The sentence to show when signing in fails.
 *
 * A refused password or code comes back as a 401 whose message is the generic
 * "Authentication is required" — the backend's shared error handler replaces
 * the specific reason. That reads as if the user forgot to sign in, so a 401
 * here is reworded. The wording stays deliberately vague about which half was
 * wrong, as the backend intends: "unknown email" would confirm who has an account.
 */
export function signInErrorMessage(caught: unknown, method: "password" | "otp"): string {
  if (!(caught instanceof ApiError)) return "Could not sign in";
  if (caught.isUnauthorized) {
    return method === "password"
      ? "Invalid email or password."
      : "That code is wrong or has expired.";
  }
  return caught.userMessage;
}
