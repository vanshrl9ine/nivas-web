"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORY_LABELS, channelColumns, withPreference, type ChannelKey } from "@/lib/account";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { notificationApi } from "@/lib/api/endpoints";
import type { NotificationCategory, NotificationPreferences } from "@/lib/api/types";
import { useAsync } from "@/lib/use-async";
import { whatsappEnabled } from "@/lib/whatsapp";

/**
 * What Nivas may send, by category and channel (F-32). Each switch saves at
 * once; payments and security messages are locked on.
 */
export function NotificationPreferencesTable({ phoneVerified }: { phoneVerified: boolean }) {
  const { data, loading, error } = useAsync(() => notificationApi.preferences(), []);
  if (loading && !data) return <Skeleton className="h-48 w-full" />;
  if (error || !data) {
    return (
      <p className="text-sm text-muted-foreground">Notification settings could not be loaded.</p>
    );
  }
  return <PreferencesTable initial={data} phoneVerified={phoneVerified} />;
}

function PreferencesTable({
  initial,
  phoneVerified,
}: {
  initial: NotificationPreferences;
  phoneVerified: boolean;
}) {
  const [prefs, setPrefs] = useState(initial);
  const withWhatsapp = whatsappEnabled();
  const columns = channelColumns(withWhatsapp);
  const [saving, setSaving] = useState<string | null>(null);

  async function toggle(key: NotificationCategory, channel: ChannelKey, value: boolean) {
    const before = prefs;
    const next = withPreference(prefs, key, channel, value);
    setPrefs(next);
    setSaving(`${key}-${channel}`);
    try {
      setPrefs(await notificationApi.savePreferences(next));
      track("profile_updated", { section: "notifications", fields: `${key}.${channel}` });
    } catch (caught) {
      setPrefs(before);
      if (!(caught instanceof ApiError && caught.isSessionExpired)) {
        toast.error(
          caught instanceof ApiError ? caught.userMessage : "Could not save that setting",
        );
      }
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Which messages Nivas sends you, and how</caption>
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="py-2 pr-4 font-medium">
              Messages
            </th>
            {columns.map((channel) => (
              <th key={channel.key} scope="col" className="px-2 py-2 text-center font-medium">
                {channel.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {prefs.categories.map((row) => {
            const words = CATEGORY_LABELS[row.key] ?? { label: row.key, hint: "" };
            return (
              <tr key={row.key} className="border-b last:border-0" data-category={row.key}>
                <th scope="row" className="py-3 pr-4 text-left align-top font-normal">
                  <span className="flex items-center gap-1 font-medium">
                    {words.label}
                    {row.locked && <Lock className="size-3.5 text-muted-foreground" aria-hidden />}
                  </span>
                  <span className="block text-xs text-muted-foreground">{words.hint}</span>
                </th>
                {columns.map((channel) => {
                  const value = row[channel.key];
                  const isWhatsapp = channel.key === "whatsapp";
                  return (
                    <td key={channel.key} className="px-2 py-3 text-center align-top">
                      {value === null ? (
                        <span className="text-muted-foreground" aria-label="Not available">
                          –
                        </span>
                      ) : (
                        <Checkbox
                          checked={value}
                          disabled={row.locked || saving !== null || (isWhatsapp && !phoneVerified)}
                          aria-label={
                            isWhatsapp
                              ? `${words.label} on WhatsApp`
                              : `${words.label} by ${channel.label.toLowerCase()}`
                          }
                          onCheckedChange={(checked) =>
                            void toggle(row.key, channel.key, checked === true)
                          }
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {withWhatsapp && (
        <p className="mt-3 text-xs text-muted-foreground" data-whatsapp-note>
          {phoneVerified
            ? "WhatsApp messages go to your verified mobile number, and only for what you tick. They are off until you turn them on."
            : "Verify your mobile number above to get messages on WhatsApp."}
        </p>
      )}
    </div>
  );
}
