import type { PageType } from "@/lib/analytics";

/**
 * The `page_type` (and `landing_template`) of a path, for `page_view` and
 * `web_vitals` (§3.21). Path templates only: nothing from the query string.
 * fe2's page-view tracker calls this with the pathname.
 */
export function pageTypeFor(pathname: string): { page_type: PageType; landing_template?: string } {
  const parts = pathname.split("/").filter(Boolean);
  const [first, second, third] = parts;
  switch (first) {
    case undefined:
      return { page_type: "home" };
    case "properties":
      return { page_type: parts.length === 2 ? "listing" : "other" };
    case "city":
      if (parts.length === 2) return { page_type: "city" };
      if (parts.length === 3 && third) return { page_type: "locality" };
      return { page_type: "other" };
    case "rent":
    case "buy":
      if (parts.length !== 2 || !second) return { page_type: "other" };
      return { page_type: "landing", landing_template: landingTemplate(second) };
    case "search":
      return { page_type: "search" };
    case "post-property":
      return { page_type: "post_property" };
    case "safety":
      return { page_type: "safety" };
    case "privacy":
    case "terms":
    case "listing-policy":
    case "refunds":
    case "cookies":
    case "grievance":
    case "contact":
    case "about":
      return { page_type: "legal" };
    case "enquiries":
      return { page_type: "my_enquiries" };
    case "dashboard":
      return { page_type: "dashboard" };
    case "account":
    case "shortlist":
    case "saved-searches":
    case "notifications":
    case "alerts":
      return { page_type: "account" };
    case "login":
    case "register":
    case "forgot-password":
    case "reset-password":
      return { page_type: "auth" };
    default:
      return { page_type: "other" };
  }
}

/** "by_owner", "commercial" or "facet": which landing template rendered. */
function landingTemplate(facet: string): string {
  if (facet.endsWith("-by-owner")) return "by_owner";
  if (/^(office-spaces|shops)-in-/.test(facet)) return "commercial";
  return "facet";
}
