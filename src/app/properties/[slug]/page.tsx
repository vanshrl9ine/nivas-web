import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { MapPin } from "lucide-react";

import {
  Breadcrumbs,
  crumbsForJsonLd,
  type Crumb,
} from "@/components/listing/breadcrumbs";
import { Gallery, type GalleryImage } from "@/components/listing/gallery";
import {
  contactListingProps,
  detailParams,
  sellerProps,
} from "@/components/listing/island-props";
import {
  ListingContactCard,
  ListingReportButton,
  ListingStickyContactBar,
} from "@/components/listing/listing-contact-islands";
import { ListingViewBeacon } from "@/components/listing/listing-view-beacon";
import { SimilarRail } from "@/components/listing/similar-rail";
import { Specs } from "@/components/listing/specs";
import { JsonLd } from "@/components/seo/json-ld";
import { ShareButton } from "@/components/share/share-button";
import { ShortlistButton } from "@/components/shortlist-button";
import { Badge } from "@/components/ui/badge";
import type { ListingResolve, SeoListingDetail } from "@/lib/api/types-seo";
import {
  formatDate,
  formatNumber,
  formatPriceFor,
  humanise,
} from "@/lib/format";
import {
  bhkFor,
  facetPurpose,
  facetSubject,
  type FacetGroup,
} from "@/lib/seo/facets";
import { isOptimisableImage, publicImageUrl } from "@/lib/seo/images";
import { graph, listingGraph } from "@/lib/seo/jsonld";
import {
  COMMERCIAL_TYPES,
  listingDescription,
  listingHeadline,
  listingTitle,
} from "@/lib/seo/listing-text";
import {
  metadataUnlessNotFound,
  pageMetadata,
  ROBOTS_INDEX,
  ROBOTS_NOINDEX_FOLLOW,
} from "@/lib/seo/metadata";
import { areaMapHref, publicAddressLine, publicCoordinates } from "@/lib/seo/listing-location";
import { redactContactDetails } from "@/lib/seo/redact";
import {
  canonicalUrl,
  cityPath,
  landingPath,
  listingPageRedirect,
  listingPath,
  localityPath,
  parseListingSegment,
} from "@/lib/seo/urls";
import { getListing, serverGet, UpstreamError } from "@/lib/server/api";

/**
 * A listing page, server-rendered (tech-design §1, FE1-04). The primary entity
 * is awaited before any JSX, with no `loading.tsx`, so 404 and 308 stay real
 * status codes. The proxy has already answered wrong slugs (301) and closed
 * listings (410); the checks here are the fallback when it couldn't resolve.
 *
 * Everything personal (shortlisted, "your listing", the phone reveal) lives in
 * client islands; the HTML is the same for every visitor and cached for 5 min.
 */

export const revalidate = 300;

export function generateStaticParams(): { slug: string }[] {
  return [];
}

type Params = Promise<{ slug: string }>;

/** The ACTIVE listing a segment names; 404 otherwise, 308 for a bare ref. */
async function loadListing(segment: string): Promise<SeoListingDetail> {
  const parsed = parseListingSegment(segment);
  if (!parsed) notFound();

  if (parsed.kind === "legacy-id") {
    // Old links, when the proxy couldn't resolve them.
    try {
      const resolved = await serverGet<ListingResolve>(
        `/api/v1/seo/listings/resolve?id=${encodeURIComponent(parsed.id)}`,
        { revalidate: 60, tags: [] },
      );
      if (resolved.ok && resolved.data.state === "LIVE")
        permanentRedirect(listingPath(resolved.data));
    } catch (error) {
      if (!(error instanceof UpstreamError && error.status === 400))
        throw error;
    }
    notFound();
  }

  const result = await getListing(parsed.ref);
  // 410 is the proxy's answer; a page can only fall back to 404 (tech-design §1.4).
  if (!result.ok || result.data.status !== "ACTIVE") notFound();
  const listing = result.data;
  // A wrong slug renders with the canonical URL; only the proxy redirects it (W1-FE1-2).
  const redirectTo = listingPageRedirect(parsed, listing);
  if (redirectTo) permanentRedirect(redirectTo);
  return listing;
}

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  // A 404 is thrown by the page, never from here (PM-SEEKER-05).
  return metadataUnlessNotFound(() => listingMetadata(props));
}

async function listingMetadata({ params }: { params: Params }): Promise<Metadata> {
  const listing = await loadListing((await params).slug);
  return pageMetadata({
    title: listingTitle(listing),
    absoluteTitle: true,
    description: listingDescription(listing),
    path: listingPath(listing),
    // Commercial detail pages stay out of the index (PD-D7, F-44).
    robots: COMMERCIAL_TYPES.has(listing.propertyType)
      ? ROBOTS_NOINDEX_FOLLOW
      : ROBOTS_INDEX,
    // opengraph-image.tsx: photo, price, type and place (FE1-15).
    generatedImage: true,
  });
}

/** The landing group a listing's own type belongs to, for "more like this" links. */
const OWN_GROUP: Partial<Record<SeoListingDetail["propertyType"], FacetGroup>> =
  {
    APARTMENT: "flats",
    PENTHOUSE: "flats",
    STUDIO: "studio-apartments",
    INDEPENDENT_HOUSE: "independent-houses",
    VILLA: "villas",
    PLOT: "plots",
    OFFICE: "office-spaces",
    SHOP: "shops",
  };

function areaLinks(
  listing: SeoListingDetail,
): { href: string; text: string }[] {
  const links: { href: string; text: string }[] = [];
  const group = OWN_GROUP[listing.propertyType];
  const bedrooms =
    group === "flats" || group === "independent-houses" || group === "villas"
      ? bhkFor(listing.bedrooms)
      : null;
  const criteria = {
    listingType: listing.listingType,
    citySlug: listing.city.slug,
  } as const;
  const subject = group ? facetSubject({ group, bedrooms }) : null;
  const purpose = facetPurpose(listing.listingType).toLowerCase();

  if (group && listing.locality) {
    const href = landingPath({
      ...criteria,
      group,
      bedrooms,
      localityUrlSlug: listing.locality.urlSlug,
    });
    if (href)
      links.push({
        href,
        text: `${subject} ${purpose} in ${listing.locality.name}`,
      });
  }
  if (group) {
    const href = landingPath({ ...criteria, group, bedrooms });
    if (href)
      links.push({
        href,
        text: `${subject} ${purpose} in ${listing.city.name}`,
      });
  }
  if (listing.locality) {
    links.push({
      href: localityPath(listing.city.slug, listing.locality.urlSlug),
      text: `All homes in ${listing.locality.name}`,
    });
  }
  links.push({
    href: cityPath(listing.city.slug),
    text: `Property in ${listing.city.name}`,
  });
  return links;
}

export default async function ListingPage({ params }: { params: Params }) {
  const listing = await loadListing((await params).slug);
  const headline = listingHeadline(listing);
  const analytics = detailParams(listing);
  const contactListing = contactListingProps(listing);

  const crumbs: Crumb[] = [
    { name: "Home", href: "/" },
    { name: listing.city.name, href: cityPath(listing.city.slug) },
    ...(listing.locality
      ? [
          {
            name: listing.locality.name,
            href: localityPath(listing.city.slug, listing.locality.urlSlug),
          },
        ]
      : []),
    { name: headline },
  ];

  // Photo URLs without a seller-written query or fragment (W2-GATE-7).
  const images: GalleryImage[] = [...listing.images]
    .sort((a, b) => a.position - b.position)
    .flatMap((image) => {
      const url = publicImageUrl(image.url);
      return url ? [{ ...image, url }] : [];
    })
    .map((image, index) => ({
      url: image.url,
      alt: image.caption
        ? `${headline}: ${redactContactDetails(image.caption)}`
        : `${headline}, photo ${index + 1}`,
      width: image.width,
      height: image.height,
      unoptimized: !isOptimisableImage(image.url, process.env),
    }));

  // F-27: the street only when the seller made it public; the pin rounded to ~1 km otherwise.
  const place = [
    publicAddressLine(listing),
    listing.locality?.name,
    listing.city.name,
    listing.pincode,
  ].filter(Boolean);

  const pin = publicCoordinates(listing);

  const description = listing.description
    ? redactContactDetails(listing.description)
    : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-28 lg:pb-6">
      <JsonLd
        data={graph(
          listingGraph(listing, listingPath(listing), crumbsForJsonLd(crumbs)),
        )}
      />
      <Breadcrumbs items={crumbs} />

      <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_360px]">
        <article className="min-w-0 space-y-6">
          <Gallery images={images} />

          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {listing.listingType === "RENT" ? "For rent" : "For sale"}
              </Badge>
              <Badge variant="outline">{humanise(listing.propertyType)}</Badge>
              {listing.seller.phoneVerified && (
                <Badge variant="outline">Phone verified</Badge>
              )}
              <div className="ml-auto flex items-center gap-2">
                <ShareButton
                  url={canonicalUrl(listingPath(listing))}
                  title={headline}
                  contentType="listing"
                  itemId={listing.id}
                />
                <ShortlistButton propertyId={listing.id} listing={analytics} />
              </div>
            </div>

            <h1 className="text-2xl font-semibold">{headline}</h1>
            <p className="text-muted-foreground">
              {redactContactDetails(listing.title)}
            </p>

            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
              <MapPin className="size-4 shrink-0" aria-hidden />
              <span>{place.join(", ")}</span>
              {pin && (
                <a
                  href={areaMapHref(pin, listing.addressVisibility === "PUBLIC")}
                  target="_blank"
                  rel="nofollow noopener noreferrer"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  {listing.addressVisibility === "PUBLIC" ? "View on map" : "View the area on a map"}
                </a>
              )}
            </p>

            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-bold">
                {formatPriceFor(listing.price, listing.listingType)}
              </span>
              {listing.pricePerSqft != null && (
                <span className="text-sm text-muted-foreground">
                  ₹{formatNumber(Math.round(listing.pricePerSqft))} per sq.ft
                </span>
              )}
              {listing.priceNegotiable && (
                <Badge variant="outline">Negotiable</Badge>
              )}
            </div>

            {listing.publishedAt && (
              <p className="text-xs text-muted-foreground">
                Listed on {formatDate(listing.publishedAt)}
              </p>
            )}
          </header>

          <Specs listing={listing} />

          {description && (
            <section aria-labelledby="listing-about" className="space-y-2">
              <h2 id="listing-about" className="font-semibold">
                About this property
              </h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            </section>
          )}

          {listing.amenities.length > 0 && (
            <section aria-labelledby="listing-amenities" className="space-y-3">
              <h2 id="listing-amenities" className="font-semibold">
                Amenities
              </h2>
              <ul className="flex flex-wrap gap-2">
                {listing.amenities.map((amenity) => (
                  <li key={amenity}>
                    <Badge variant="secondary" className="font-normal">
                      {humanise(amenity)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="listing-area" className="space-y-3">
            <h2 id="listing-area" className="font-semibold">
              Explore{" "}
              {listing.locality ? listing.locality.name : listing.city.name}
            </h2>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {areaLinks(listing).map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-primary hover:underline"
                  >
                    {link.text}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <ListingReportButton listingId={listing.id} />
        </article>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div>
            <ListingContactCard
              listing={contactListing}
              seller={sellerProps(listing.seller)}
            />
          </div>
        </aside>
      </div>

      <Suspense fallback={null}>
        <SimilarRail listing={listing} />
      </Suspense>

      <ListingStickyContactBar
        listing={contactListing}
        seller={sellerProps(listing.seller)}
        slug={listing.slug}
      />
      <ListingViewBeacon listingId={listing.id} params={analytics} />
    </div>
  );
}
