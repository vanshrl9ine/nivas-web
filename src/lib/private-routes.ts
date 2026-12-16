/**
 * The private routes (backlog §3.9): signed-in screens and the auth flow.
 * Each one's layout carries `robots: ROBOTS_PRIVATE` (noindex, nofollow),
 * robots.txt disallows them, and no promotion renders on them (T-01, PL-11)
 * except the alert sponsor in `/notifications` (F-07).
 */
export const PRIVATE_ROUTE_ROOTS = [
  "login",
  "register",
  "forgot-password",
  "reset-password",
  "dashboard",
  "shortlist",
  "saved-searches",
  "notifications",
  "enquiries",
  "account",
  "admin",
  "alerts",
  "compare",
] as const;

export type PrivateRouteRoot = (typeof PRIVATE_ROUTE_ROOTS)[number];

/** True for a pathname under one of the private routes. */
export function isPrivatePath(pathname: string): boolean {
  const root = pathname.split(/[?#]/)[0].split("/").filter(Boolean)[0]?.toLowerCase() ?? "";
  return (PRIVATE_ROUTE_ROOTS as readonly string[]).includes(root);
}
