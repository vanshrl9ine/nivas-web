import { isPrivatePath } from "@/lib/private-routes";

/**
 * True where promotion may render (T-01, PL-11): public pages, plus the alert
 * sponsor in `/notifications` (F-07). Never on the other private pages.
 */
export function promotionAllowedOn(pathname: string | null): boolean {
  if (!pathname) return true;
  const root = pathname.split(/[?#]/)[0].split("/").filter(Boolean)[0]?.toLowerCase();
  return root === "notifications" || !isPrivatePath(pathname);
}
