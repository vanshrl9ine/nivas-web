import Ajv, { type ValidateFunction } from "ajv";

import type { JsonLdGraph, JsonLdNode } from "../jsonld";

import breadcrumbList from "./breadcrumb-list.json";
import faqPage from "./faq-page.json";
import itemList from "./item-list.json";
import organization from "./organization.json";
import productOffer from "./product-offer.json";
import realEstateListing from "./real-estate-listing.json";
import website from "./website.json";

/**
 * Validates JSON-LD graphs against Google's required fields per node type.
 * Test-only (ajv is a dev dependency): the builder tests use it, and qa2's
 * HTML crawl check can import it for every page's `<script type="application/ld+json">`.
 */
const ajv = new Ajv({ allErrors: true });

const BY_TYPE: Readonly<Record<string, ValidateFunction>> = {
  BreadcrumbList: ajv.compile(breadcrumbList),
  FAQPage: ajv.compile(faqPage),
  ItemList: ajv.compile(itemList),
  Organization: ajv.compile(organization),
  Product: ajv.compile(productOffer),
  RealEstateListing: ajv.compile(realEstateListing),
  WebSite: ajv.compile(website),
};

function schemaFor(node: JsonLdNode): ValidateFunction | undefined {
  const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
  const known = types.find((type) => type !== undefined && BY_TYPE[type]);
  return known ? BY_TYPE[known] : undefined;
}

/** Problems found, as "Type: path message" lines; empty when every known node is valid. */
export function validateJsonLd(data: JsonLdGraph | JsonLdNode): string[] {
  const nodes = "@graph" in data ? (data["@graph"] as JsonLdNode[]) : [data];
  const problems: string[] = [];
  for (const node of nodes) {
    const validate = schemaFor(node);
    if (!validate) continue;
    if (!validate(node)) {
      for (const error of validate.errors ?? []) {
        problems.push(`${String(node["@type"])}: ${error.instancePath || "/"} ${error.message ?? "invalid"}`);
      }
    }
  }
  return problems;
}
