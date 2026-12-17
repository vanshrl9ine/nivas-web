/**
 * WhatsApp as a channel (F-41): off unless `NEXT_PUBLIC_WHATSAPP_ENABLED` is
 * on, to match the backend's `NIVAS_WHATSAPP_ENABLED`. Off means no WhatsApp
 * column in notification settings and no WhatsApp option for sign-in codes.
 * If the flag and the backend disagree, the API's `400 channel_unavailable`
 * is handled where a code is requested.
 *
 * Written out in full so Next inlines it at build time.
 */
import { ApiError } from "@/lib/api/client";
import { isFlagOn } from "@/lib/flags";

export function whatsappEnabled(
  value: string | undefined = process.env.NEXT_PUBLIC_WHATSAPP_ENABLED,
) {
  return isFlagOn(value);
}

export const WHATSAPP_UNAVAILABLE =
  "WhatsApp codes aren't available right now. We can send the code by SMS instead.";

/**
 * BE3-20: a WhatsApp code request while WhatsApp is off on the backend answers
 * `400 channel_unavailable`. The sign-in form then stops offering WhatsApp and
 * goes back to SMS with this message. Null for any other error.
 */
export function whatsappFallback(caught: unknown): { channel: "SMS"; message: string } | null {
  return caught instanceof ApiError && caught.code === "channel_unavailable"
    ? { channel: "SMS", message: WHATSAPP_UNAVAILABLE }
    : null;
}
