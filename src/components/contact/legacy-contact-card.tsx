"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

import { LeadForm } from "@/components/contact/lead-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { leadApi } from "@/lib/api/endpoints";
import type { PropertyDetailResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format";
import type { ListingParams } from "@/lib/analytics";
import { useAsync } from "@/lib/use-async";

/**
 * The contact panel on today's client-rendered listing page: the seller, then
 * the enquiry form.
 *
 * Kept only until the server-rendered detail page (FE1-04) mounts the new
 * `ContactCard` from `./contact-card`, which never shows a phone number
 * (DEC-01). Removed with FE2-03.
 *
 * Signed in, it remembers an earlier enquiry ("You enquired on 12 Dec") so a
 * reload does not look like a fresh start, and on the seller's own listing it
 * offers management instead of a form the API would refuse.
 */
export function LegacyContactCard({
  property,
  listing,
}: {
  property: PropertyDetailResponse;
  listing?: ListingParams;
}) {
  const { user } = useAuth();
  const own = user !== null && user.id === property.owner?.id;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{own ? "Your listing" : "Contact the owner"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md bg-muted/50 p-3 text-sm">
          <div className="font-medium">{property.owner?.fullName ?? "Owner"}</div>
          {property.owner?.phone && (
            <div className="text-muted-foreground">{property.owner.phone}</div>
          )}
        </div>
        {own ? (
          <div className="flex flex-col gap-2">
            <Button asChild size="sm">
              <Link href={`/dashboard/listings/${property.id}`}>Manage this listing</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/dashboard/leads?propertyId=${property.id}`}>See its enquiries</Link>
            </Button>
          </div>
        ) : user ? (
          <SignedInContact propertyId={property.id} listing={listing} />
        ) : (
          <LeadForm propertyId={property.id} listing={listing} />
        )}
      </CardContent>
    </Card>
  );
}

function SignedInContact({ propertyId, listing }: { propertyId: string; listing?: ListingParams }) {
  // Quiet on failure: the form below still works without this.
  const { data } = useAsync(() => leadApi.myEnquiries(), [propertyId]);
  const [writeAgain, setWriteAgain] = useState(false);
  // The §3 list is a plain array of enquiries and reveals; only an enquiry counts here.
  const previous = data?.find(
    (enquiry) => enquiry.type === "ENQUIRY" && enquiry.listing?.id === propertyId,
  );

  if (previous && !writeAgain) {
    return (
      <div className="space-y-3 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="size-4 text-emerald-600" />
          You enquired on {formatDate(previous.createdAt)}
        </p>
        {previous.message && (
          <p className="rounded-md border p-3 text-muted-foreground">{previous.message}</p>
        )}
        <p className="text-muted-foreground">The owner has your details and will be in touch.</p>
        <Button variant="outline" size="sm" onClick={() => setWriteAgain(true)}>
          Send another message
        </Button>
      </div>
    );
  }
  return <LeadForm propertyId={propertyId} listing={listing} />;
}
