/**
 * Share links (F-21). The shared URL is the page's canonical plus
 * `utm_source=share&utm_medium={channel}`; landings and hubs ignore `utm_*`
 * for their index decision and every canonical drops it, so a shared link
 * never creates a second indexable URL.
 */

export type ShareChannel = "web_share" | "copy" | "whatsapp" | "email";

export function shareUrl(canonical: string, channel: ShareChannel): string {
  const url = new URL(canonical);
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith("utm_")) url.searchParams.delete(key);
  }
  url.searchParams.set("utm_source", "share");
  url.searchParams.set("utm_medium", channel);
  return url.toString();
}

export function whatsappHref(title: string, canonical: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${title} ${shareUrl(canonical, "whatsapp")}`)}`;
}

export function emailHref(title: string, canonical: string): string {
  const body = `${title}\n\n${shareUrl(canonical, "email")}`;
  return `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
