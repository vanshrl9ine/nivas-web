import type { Metadata } from "next";
import Link from "next/link";
import { FileWarning } from "lucide-react";

import { JsonLd } from "@/components/seo/json-ld";
import type { LegalConfig } from "@/lib/legal/company";
import {
  DRAFT_NOTICE,
  type FilledLegalBlock,
  fillLegalDocument,
  type LegalDocument,
} from "@/lib/legal/documents";
import { breadcrumbs, graph } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/metadata";

/** Indexable, self-canonical metadata for a legal or company page. */
export function legalMetadata(doc: LegalDocument): Metadata {
  return pageMetadata({ title: doc.title, description: doc.description, path: doc.path });
}

function formatUpdated(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(
    new Date(`${iso}T00:00:00+05:30`),
  );
}

function Block({ block }: { block: FilledLegalBlock }) {
  if (typeof block === "string") return <p>{block}</p>;
  if ("list" in block) {
    return (
      <ul className="list-disc space-y-1 pl-5">
        {block.list.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }
  return (
    <p>
      {block.before}{" "}
      <a href={`mailto:${block.email}`} className="font-medium underline underline-offset-4">
        {block.email}
      </a>
      {block.after ?? ""}
    </p>
  );
}

/**
 * A static legal or company page (FE2-09): server-rendered, indexable, with
 * its breadcrumb, the date of the last change and, while `draft`, the visible
 * DRAFT notice (DEC-09). A legal page passes `awaitsApproval(doc)`, read on
 * each request like `legal`, the company's runtime config (`legalConfig()`,
 * DEC-112 a), which a page whose text names the company or a mailbox must pass.
 */
export function LegalPage({
  doc: source,
  draft,
  legal,
  children,
}: {
  doc: LegalDocument;
  draft: boolean;
  legal?: LegalConfig;
  children?: React.ReactNode;
}) {
  const doc = fillLegalDocument(source, legal);
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <JsonLd data={graph(breadcrumbs([{ name: "Home", path: "/" }, { name: doc.title }]))} />
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted-foreground">
        <Link href="/" className="underline-offset-4 hover:underline">
          Home
        </Link>{" "}
        › <span aria-current="page">{doc.title}</span>
      </nav>

      {draft && (
        <div
          role="note"
          className="mb-6 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950"
        >
          <FileWarning className="size-4 shrink-0" aria-hidden />
          {DRAFT_NOTICE}
        </div>
      )}

      <h1 className="text-3xl font-semibold tracking-tight">{doc.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Last updated {formatUpdated(doc.updated)}
      </p>
      <p className="mt-6 text-base leading-relaxed">{doc.intro}</p>

      {doc.sections.map((section) => (
        <section key={section.heading} className="mt-8 space-y-3 leading-relaxed">
          <h2 className="text-xl font-semibold">{section.heading}</h2>
          {section.body.map((block, index) => (
            <Block key={index} block={block} />
          ))}
        </section>
      ))}

      {children}
    </article>
  );
}
