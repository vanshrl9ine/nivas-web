import type { Metadata } from "next";

import { LandingRoute, landingMetadata, type LandingRouteProps } from "@/components/landing/landing-route";

/**
 * `/rent/{facet}` (grammar §3.19). Dynamic because it reads `?page=`; its
 * search data is cached for 300 s. No `loading.tsx`: 404 and 301/308 must be
 * real status codes.
 */
export function generateMetadata(props: LandingRouteProps): Promise<Metadata> {
  return landingMetadata("rent", props);
}

export default function RentLandingPage(props: LandingRouteProps) {
  return <LandingRoute section="rent" {...props} />;
}
