import type { PropertyType } from "@/lib/api/types";
import type { SeoListingDetail } from "@/lib/api/types-seo";
import { humanise } from "@/lib/format";

import { listingDescription, listingHeadline } from "./listing-text";
import { publicCoordinates } from "./listing-location";
import { publicImageUrl } from "./images";
import { publicReraId } from "./redact";
import { absoluteUrl, siteUrl } from "./urls";

/**
 * Structured data builders (tech-design §4). Each page emits one `@graph`
 * through `<JsonLd data={graph(...)} />`.
 *
 * Inputs are the typed SEO API responses and page text, so a builder can't see
 * seller contact data. Never pass seller names, phones, emails, street addresses
 * or agent RERA numbers in (T-23).
 *
 * The node shapes are checked against the JSON Schemas in `__schemas__/`
 * (Google's required fields), in the builder tests and qa2's HTML crawl.
 */

export type JsonLdValue = string | number | boolean | null | JsonLdNode | JsonLdValue[];

export interface JsonLdNode {
  "@type"?: string | string[];
  "@id"?: string;
  [key: string]: JsonLdValue | undefined;
}

export interface JsonLdGraph {
  "@context": "https://schema.org";
  "@graph": JsonLdNode[];
}

/** Joins nodes (and arrays of nodes) into one graph; nulls are skipped. */
export function graph(...nodes: (JsonLdNode | JsonLdNode[] | null | undefined)[]): JsonLdGraph {
  return {
    "@context": "https://schema.org",
    "@graph": nodes.flat().filter((node): node is JsonLdNode => node != null),
  };
}

/** Comma-separated `NIVAS_SOCIAL_URLS` for `Organization.sameAs`. */
function socialUrls(): string[] {
  return (process.env.NIVAS_SOCIAL_URLS ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter((url) => /^https:\/\//.test(url));
}

/** Home page only. */
export function organization(): JsonLdNode {
  const site = siteUrl();
  const sameAs = socialUrls();
  return {
    "@type": "Organization",
    "@id": `${site}/#org`,
    name: "Nivas",
    url: `${site}/`,
    logo: { "@type": "ImageObject", url: `${site}/brand/logo-512.png`, width: 512, height: 512 },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

/** Home page only. */
export function webSite(): JsonLdNode {
  const site = siteUrl();
  return {
    "@type": "WebSite",
    "@id": `${site}/#website`,
    url: `${site}/`,
    name: "Nivas",
    inLanguage: "en-IN",
    publisher: { "@id": `${site}/#org` },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${site}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

/** One crumb. Every crumb but the last carries a site path; the last is the current page. */
export interface BreadcrumbItem {
  name: string;
  path?: string;
}

/** BreadcrumbList for every indexable page: Home › City › Locality › page. */
export function breadcrumbs(items: BreadcrumbItem[], id?: string): JsonLdNode {
  return {
    "@type": "BreadcrumbList",
    ...(id ? { "@id": id } : {}),
    itemListElement: items.map((item, index) => {
      const last = index === items.length - 1;
      return {
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        ...(!last && item.path ? { item: absoluteUrl(item.path) } : {}),
      };
    }),
  };
}

/** Summary ItemList of listing URLs (organic results on this page only, never promoted). */
export function itemList(paths: string[]): JsonLdNode {
  return {
    "@type": "ItemList",
    itemListOrder: "https://schema.org/ItemListUnordered",
    numberOfItems: paths.length,
    itemListElement: paths.map((path, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: absoluteUrl(path),
    })),
  };
}

/** A visible question and its visible answer; the JSON-LD text must equal the page text. */
export interface FaqEntry {
  question: string;
  answer: string;
}

/** FAQPage, only where real FAQs are on the page. */
export function faqPage(qa: FaqEntry[]): JsonLdNode {
  return {
    "@type": "FAQPage",
    mainEntity: qa.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  };
}

/** schema.org type of the home itself; every one is paired with Product (§4.2). */
const HOME_TYPES: Readonly<Record<PropertyType, string>> = {
  APARTMENT: "Apartment",
  STUDIO: "Apartment",
  PENTHOUSE: "Apartment",
  INDEPENDENT_HOUSE: "SingleFamilyResidence",
  VILLA: "House",
  PLOT: "Place",
  OFFICE: "Place",
  SHOP: "Place",
};

const MAX_IMAGES = 6;

/** A plain decimal string with no grouping or exponent: "63500", "9500000.5". */
export function priceString(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2).replace(/0$/, "");
}

/** At most 3 decimals (about 100 m); never more precise than the API sent. */
function imageUrl(src: string): string | null {
  const url = publicImageUrl(src);
  if (!url) return null;
  return url.startsWith("/") ? absoluteUrl(url) : url;
}

/**
 * The listing page's nodes: RealEstateListing, the Product/home with its Offer,
 * and, given `crumbs`, the BreadcrumbList (tech-design §4.2). `path` is the
 * canonical listing path. Only fields the page itself shows are used; the
 * seller (name, agency RERA number, phone), the street address (even a public
 * one), the seller's free text and view counts are left out on purpose (T-23,
 * F-27). The project RERA id is allowed. The pin has 3 decimals for a public
 * address and 2 (about 1 km) for a private one.
 */
export function listingGraph(listing: SeoListingDetail, path: string, crumbs?: BreadcrumbItem[]): JsonLdNode[] {
  const url = absoluteUrl(path);
  const name = listingHeadline(listing);
  const rent = listing.listingType === "RENT";
  const homeType = HOME_TYPES[listing.propertyType] ?? "Place";
  const price = priceString(listing.price);

  const images = [...listing.images]
    .sort((a, b) => a.position - b.position)
    .map((image) => imageUrl(image.url))
    .filter((image): image is string => image !== null)
    .slice(0, MAX_IMAGES);
  const area = listing.carpetAreaSqft ?? listing.builtUpAreaSqft;
  const pin = publicCoordinates(listing);
  const rera = publicReraId(listing.reraId);

  const offer: JsonLdNode = {
    "@type": "Offer",
    url,
    price,
    priceCurrency: "INR",
    availability: "https://schema.org/InStock",
    businessFunction: rent ? "http://purl.org/goodrelations/v1#LeaseOut" : "http://purl.org/goodrelations/v1#Sell",
    ...(listing.availableFrom ? { availabilityStarts: listing.availableFrom } : {}),
    ...(listing.publishedAt ? { validFrom: listing.publishedAt } : {}),
    ...(rent
      ? {
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price,
            priceCurrency: "INR",
            unitCode: "MON",
            referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" },
          },
        }
      : {}),
  };

  const home: JsonLdNode = {
    "@type": ["Product", homeType],
    "@id": `${url}#home`,
    name,
    description: listingDescription(listing),
    ...(images.length > 0 ? { image: images } : {}),
    category: `${humanise(listing.propertyType)} ${rent ? "for rent" : "for sale"}`,
    ...(listing.bedrooms != null ? { numberOfRooms: listing.bedrooms, numberOfBedrooms: listing.bedrooms } : {}),
    ...(listing.bathrooms != null ? { numberOfBathroomsTotal: listing.bathrooms } : {}),
    ...(area ? { floorSize: { "@type": "QuantitativeValue", value: area, unitCode: "FTK" } } : {}),
    address: {
      "@type": "PostalAddress",
      addressLocality: listing.locality?.name ?? listing.city.name,
      addressRegion: listing.city.state,
      ...(listing.pincode ? { postalCode: listing.pincode } : {}),
      addressCountry: "IN",
    },
    ...(pin ? { geo: { "@type": "GeoCoordinates", latitude: pin.latitude, longitude: pin.longitude } } : {}),
    ...(listing.amenities.length > 0
      ? {
          amenityFeature: listing.amenities.map((amenity) => ({
            "@type": "LocationFeatureSpecification",
            name: humanise(amenity),
            value: true,
          })),
        }
      : {}),
    // The same shape check as the visible Specs row (W2-GATE-2); otherwise no identifier.
    ...(rera ? { identifier: { "@type": "PropertyValue", propertyID: "RERA", value: rera } } : {}),
    offers: offer,
  };

  const nodes: JsonLdNode[] = [
    {
      "@type": "RealEstateListing",
      "@id": `${url}#listing`,
      url,
      name,
      ...(listing.publishedAt ? { datePosted: listing.publishedAt } : {}),
      ...(listing.updatedAt ? { dateModified: listing.updatedAt } : {}),
      inLanguage: "en-IN",
      mainEntity: { "@id": `${url}#home` },
      ...(crumbs && crumbs.length > 0 ? { breadcrumb: { "@id": `${url}#breadcrumb` } } : {}),
    },
    home,
  ];
  if (crumbs && crumbs.length > 0) nodes.push(breadcrumbs(crumbs, `${url}#breadcrumb`));
  return nodes;
}

/**
 * JSON for a `<script type="application/ld+json">`. `<` and the JS line
 * separators are escaped, so a title containing `</script>` stays inert.
 */
export function serializeJsonLd(data: JsonLdGraph | JsonLdNode): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
