import {
  SAVED_SEARCH_FREQUENCIES,
  type AlertChannels,
  type SavedSearchFrequency,
  type SavedSearchResponse,
} from "@/lib/api/types";

export { SAVED_SEARCH_FREQUENCIES };

/** On the saved-searches page: what each frequency means. */
export const FREQUENCY_LABELS: Record<SavedSearchFrequency, string> = {
  INSTANT: "Instant",
  DAILY: "Daily",
  WEEKLY: "Weekly",
  OFF: "Off",
};

/** In the save dialog, as an answer to "Alert me". */
export const FREQUENCY_CHOICES: Record<SavedSearchFrequency, string> = {
  INSTANT: "As soon as something matches",
  DAILY: "A daily digest",
  WEEKLY: "A weekly digest",
  OFF: "Don't alert me",
};

/** The API's frequency on today's scale: the older `NONE` is `OFF`; anything unknown too. */
export function frequencyOf(value: string | null | undefined): SavedSearchFrequency {
  if (value === "NONE") return "OFF";
  return (SAVED_SEARCH_FREQUENCIES as readonly string[]).includes(value ?? "")
    ? (value as SavedSearchFrequency)
    : "OFF";
}

/** Both channels on unless the API says otherwise (§3.15 default). */
export function channelsOf(saved: Pick<SavedSearchResponse, "channels">): AlertChannels {
  return { email: saved.channels?.email ?? true, inApp: saved.channels?.inApp ?? true };
}

/** "Daily alerts by email and in the app", "Alerts off". */
export function describeAlerts(frequency: SavedSearchFrequency, channels: AlertChannels): string {
  if (frequency === "OFF" || (!channels.email && !channels.inApp)) return "Alerts off";
  const where = [channels.email ? "by email" : null, channels.inApp ? "in the app" : null]
    .filter(Boolean)
    .join(" and ");
  return `${FREQUENCY_LABELS[frequency]} alerts ${where}`;
}
