"use client";

import { ListingCardTile } from "@/components/listing-card-tile";
import { shortlistApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth-context";
import { useAsync } from "@/lib/use-async";

/**
 * The visitor's own trail, signed in or not (the backend keys an anonymous
 * visitor by a hashed client fingerprint). Client-only: it is per visitor, so
 * it can never be part of the cached page. Waits for the session to be restored
 * so a signed-in user's trail is asked for with their token. Hidden when empty
 * or failing: it is a convenience, not the point of the page.
 */
export function RecentlyViewed() {
  const { user, loading: sessionLoading } = useAuth();
  const { data } = useAsync(
    () => (sessionLoading ? Promise.resolve(null) : shortlistApi.recentlyViewed()),
    [sessionLoading, user?.id ?? null],
  );

  if (!data || data.length === 0) return null;

  return (
    <section aria-labelledby="recently-viewed" className="space-y-4">
      <h2 id="recently-viewed" className="text-xl font-semibold">
        Recently viewed
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.slice(0, 8).map((listing) => (
          <ListingCardTile key={listing.id} listing={listing} />
        ))}
      </div>
    </section>
  );
}
