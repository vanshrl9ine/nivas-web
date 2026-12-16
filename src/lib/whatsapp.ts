/**
 * WhatsApp as a channel (F-41): off unless `NEXT_PUBLIC_WHATSAPP_ENABLED` is
 * on, to match the backend's `NIVAS_WHATSAPP_ENABLED`. Off means no WhatsApp
 * column in notification settings and no WhatsApp option for sign-in codes.
 * If the flag and the backend disagree, the API's `400 channel_unavailable`
 * is handled where a code is requested.
 *
 * Written out in full so Next inlines it at build time.
 */
import { isFlagOn } from "@/lib/security/headers";

export function whatsappEnabled(
  value: string | undefined = process.env.NEXT_PUBLIC_WHATSAPP_ENABLED,
) {
  return isFlagOn(value);
}

export const WHATSAPP_UNAVAILABLE =
  "WhatsApp codes aren't available right now. We can send the code by SMS instead.";
