import { serializeJsonLd, type JsonLdGraph, type JsonLdNode } from "@/lib/seo/jsonld";

/**
 * Structured data for a page: `<JsonLd data={graph(breadcrumbs(...), ...)} />`.
 * A server component. The escaped serialiser makes this the one safe place
 * for `dangerouslySetInnerHTML` (FE1-07 enforces that with ESLint).
 */
export function JsonLd({ data }: { data: JsonLdGraph | JsonLdNode }) {
  return (
    <script
      type="application/ld+json"
      // Escaped by serializeJsonLd: no "<" reaches the HTML.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
