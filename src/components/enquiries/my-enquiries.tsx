import Link from "next/link";
import { ImageOff, Phone, Search } from "lucide-react";

import { OpenLinkButton } from "@/components/contact/open-link-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { NO_LONGER_LISTED, displayPhone, type EnquiryRow } from "@/lib/my-enquiries";

/** The list on `/enquiries`, newest first, or the empty state. */
export function MyEnquiriesList({ rows }: { rows: readonly EnquiryRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="font-medium">No enquiries yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          When you message a seller or view their number, it is kept here so you can find the home
          and the number again.
        </p>
        <Button asChild className="mt-4">
          <Link href="/search">
            <Search className="size-4" />
            Search homes
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <ol className="divide-y rounded-lg border" aria-label="Your enquiries">
      {rows.map((row) => (
        <li key={row.id} className="flex gap-3 p-3 sm:gap-4 sm:p-4" data-enquiry={row.id}>
          <div className="size-16 shrink-0 overflow-hidden rounded-md bg-muted sm:size-20">
            {row.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={row.image} alt="" className="size-full object-cover" loading="lazy" />
            ) : (
              <div className="flex size-full items-center justify-center text-muted-foreground">
                <ImageOff className="size-5" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={row.kind === "Phone viewed" ? "secondary" : "outline"}>
                {row.kind}
              </Badge>
              {!row.href && <Badge variant="secondary">{NO_LONGER_LISTED}</Badge>}
              <span className="text-xs text-muted-foreground">{formatDate(row.createdAt)}</span>
            </div>

            <p className="font-medium leading-snug">
              {row.href ? (
                <Link href={row.href} className="hover:underline">
                  {row.title}
                </Link>
              ) : (
                row.title
              )}
            </p>
            {(row.place || row.price) && (
              <p className="text-sm text-muted-foreground">
                {[row.price, row.place].filter(Boolean).join(" · ")}
              </p>
            )}
            {row.message && (
              <p className="line-clamp-3 border-l-2 pl-2 text-sm text-muted-foreground">
                {row.message}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {row.phone && (
                <OpenLinkButton action="call" url={`tel:${row.phone}`} size="sm" variant="outline">
                  <Phone className="size-4" />
                  {displayPhone(row.phone)}
                </OpenLinkButton>
              )}
              {row.href && (
                <Button asChild size="sm" variant="ghost">
                  <Link href={`${row.href}#contact`}>Enquire again</Link>
                </Button>
              )}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
