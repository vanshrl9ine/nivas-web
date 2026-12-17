/**
 * The kind of URL that answered 404, for `not_found_view` {path_type}: enough
 * to see which templates send visitors to dead ends, without the path itself.
 */
export type NotFoundPathType =
  | "listing"
  | "city"
  | "locality"
  | "landing"
  | "search"
  | "account"
  | "dashboard"
  | "legal"
  | "other";

const ACCOUNT_ROOTS = [
  "login",
  "register",
  "forgot-password",
  "reset-password",
  "account",
  "shortlist",
  "saved-searches",
  "notifications",
  "enquiries",
  "alerts",
];
const LEGAL_ROOTS = [
  "privacy",
  "terms",
  "listing-policy",
  "refunds",
  "cookies",
  "grievance",
  "contact",
  "about",
  "safety",
];

export function notFoundPathType(pathname: string): NotFoundPathType {
  const segments = pathname.split(/[?#]/)[0].split("/").filter(Boolean);
  const root = (segments[0] ?? "").toLowerCase();
  if (root === "properties") return "listing";
  if (root === "city") return segments.length > 2 ? "locality" : "city";
  if (root === "rent" || root === "buy") return "landing";
  if (root === "search") return "search";
  if (root === "dashboard" || root === "admin") return "dashboard";
  if (ACCOUNT_ROOTS.includes(root)) return "account";
  if (LEGAL_ROOTS.includes(root)) return "legal";
  return "other";
}
