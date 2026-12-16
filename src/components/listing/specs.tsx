import type { SeoListingDetail } from "@/lib/api/types-seo";
import { formatArea, formatBedrooms, formatDate, formatPrice, humanise } from "@/lib/format";
import { publicReraId } from "@/lib/seo/redact";

type SpecFields = Pick<
  SeoListingDetail,
  | "propertyType"
  | "bedrooms"
  | "bathrooms"
  | "balconies"
  | "carpetAreaSqft"
  | "builtUpAreaSqft"
  | "furnishing"
  | "floorNumber"
  | "totalFloors"
  | "ageYears"
  | "facing"
  | "possessionStatus"
  | "tenantPreference"
  | "availableFrom"
  | "listingType"
  | "maintenanceMonthly"
  | "securityDeposit"
  | "reraId"
>;

/** The rows a listing has a value for; empty facts are left out, not shown as "—". */
export function specRows(listing: SpecFields): { label: string; value: string }[] {
  const rows: { label: string; value: string | null }[] = [
    {
      label: "Bedrooms",
      value: listing.bedrooms != null && listing.propertyType !== "PLOT" ? formatBedrooms(listing.bedrooms) : null,
    },
    { label: "Bathrooms", value: listing.bathrooms != null ? String(listing.bathrooms) : null },
    { label: "Balconies", value: listing.balconies != null ? String(listing.balconies) : null },
    { label: "Carpet area", value: listing.carpetAreaSqft ? formatArea(listing.carpetAreaSqft) : null },
    { label: "Built-up area", value: listing.builtUpAreaSqft ? formatArea(listing.builtUpAreaSqft) : null },
    { label: "Furnishing", value: listing.furnishing ? humanise(listing.furnishing) : null },
    {
      label: "Floor",
      value:
        listing.floorNumber != null
          ? `${listing.floorNumber === 0 ? "Ground" : listing.floorNumber}${listing.totalFloors ? ` of ${listing.totalFloors}` : ""}`
          : null,
    },
    { label: "Age", value: listing.ageYears != null ? `${listing.ageYears} ${listing.ageYears === 1 ? "year" : "years"}` : null },
    { label: "Facing", value: listing.facing ? humanise(listing.facing) : null },
    { label: "Possession", value: listing.possessionStatus ? humanise(listing.possessionStatus) : null },
    {
      label: "Preferred tenants",
      value: listing.listingType === "RENT" && listing.tenantPreference ? humanise(listing.tenantPreference) : null,
    },
    { label: "Available from", value: listing.availableFrom ? formatDate(listing.availableFrom) : null },
    {
      label: "Maintenance",
      value: listing.maintenanceMonthly != null ? `${formatPrice(listing.maintenanceMonthly)}/month` : null,
    },
    { label: "Security deposit", value: listing.securityDeposit != null ? formatPrice(listing.securityDeposit) : null },
    // The project's RERA registration (F-30); never an agent's RERA number.
    // Shown only with a registration's shape (W2-GATE-2): free text could carry a phone number.
    { label: "Project RERA", value: publicReraId(listing.reraId) },
  ];
  return rows.filter((row): row is { label: string; value: string } => row.value !== null);
}

/** Server-rendered key facts of a listing, as a description list. */
export function Specs({ listing }: { listing: SpecFields }) {
  const rows = specRows(listing);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="listing-specs" className="space-y-3">
      <h2 id="listing-specs" className="font-semibold">
        Key facts
      </h2>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {rows.map((row) => (
          <div key={row.label} className="space-y-0.5">
            <dt className="text-xs text-muted-foreground">{row.label}</dt>
            <dd className="text-sm font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
