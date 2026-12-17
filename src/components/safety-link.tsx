"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { track } from "@/lib/analytics";

/** Where a safety link was followed from, for `safety_link_clicked {from}` (F-29). */
export type SafetyLinkFrom =
  | "contact_card"
  | "enquiry_sent"
  | "reveal"
  | "report"
  | "footer"
  | "gone_page";

/** A link to `/safety` that says where it was followed from. */
export function SafetyLink({
  from,
  children = "Safety tips",
  className = "underline underline-offset-4",
}: {
  from: SafetyLinkFrom;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href="/safety"
      className={className}
      onClick={() => track("safety_link_clicked", { from })}
    >
      {children}
    </Link>
  );
}
