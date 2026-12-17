import { ApiError } from "@/lib/api/client";

/** Copy for a failed `POST /auth/password/forgot` or `/reset` (§3.7, DEC-32). */
export function resetErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Please try again.";
  if (error.code === "invalid_token") {
    return "This reset link or code is wrong or has expired. Ask for a new one.";
  }
  if (error.status === 429) return "Too many attempts. Try again in a little while.";
  if (error.status === 503) {
    return "We couldn't send a code right now. Try again in a few minutes or use your email.";
  }
  return error.userMessage;
}

/** Shown after either request, whether or not an account matched (no account enumeration). */
export function sentMessage(channel: "email" | "phone"): string {
  return channel === "email"
    ? "If an account uses that email, we've sent it a link to reset the password. The link works for 30 minutes."
    : "If an account uses that number, we've sent it a 6-digit code. It works for 30 minutes.";
}
