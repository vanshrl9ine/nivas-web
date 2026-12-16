import { toast } from "sonner";

import { ApiError } from "./client";

/**
 * Toasts why a request failed, or the fallback for a non-API error.
 *
 * Says nothing when the session expired: the auth context has already said
 * so, once, and a second toast ("Authentication is required") beside it only
 * repeats the news less clearly.
 */
export function toastApiError(caught: unknown, fallback: string) {
  if (caught instanceof ApiError && caught.isSessionExpired) return;
  toast.error(caught instanceof ApiError ? caught.userMessage : fallback);
}
