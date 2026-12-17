"use client";

import { Check, Link2, Mail, MessageCircle, Share2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { track } from "@/lib/analytics";

import { emailHref, shareUrl, whatsappHref, type ShareChannel } from "./share-url";

/**
 * Share a page (F-21): the Web Share API on phones (a coarse pointer that has
 * it), otherwise a menu with Copy link, WhatsApp and email. The shared URL is
 * the canonical plus `utm_source=share&utm_medium={channel}`. Reports GA
 * `share` with the method, content type and item id.
 *
 * Contract (backlog §1.4), also used by fe2's sticky bar overflow.
 */
export interface ShareButtonProps {
  /** The canonical URL of the page, absolute. */
  url: string;
  title: string;
  /** GA `share.content_type`, e.g. "listing", "locality", "landing". */
  contentType: string;
  /** GA `share.item_id`: the listing id or the page path; never personal data. */
  itemId: string;
  className?: string;
}

function prefersNativeShare(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: coarse)").matches === true
  );
}

export function ShareButton({ url, title, contentType, itemId, className }: ShareButtonProps) {
  const [copied, setCopied] = useState(false);
  const report = (method: ShareChannel) => track("share", { method, content_type: contentType, item_id: itemId });

  const nativeShare = async () => {
    if (!prefersNativeShare()) return;
    try {
      await navigator.share({ title, url: shareUrl(url, "web_share") });
      report("web_share");
    } catch {
      // Cancelled or refused: nothing was shared.
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(url, "copy"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      report("copy");
    } catch {
      // Clipboard refused (insecure context or permission): leave the menu as is.
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={className}
          // On a phone the share sheet replaces the menu: keep Radix from opening it
          // (it opens on pointerdown and skips that when the event is prevented).
          onPointerDown={(event) => {
            if (prefersNativeShare()) event.preventDefault();
          }}
          onClick={() => void nativeShare()}
        >
          <Share2 className="size-4" aria-hidden />
          Share
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            void copy();
          }}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
          <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={whatsappHref(title, url)} target="_blank" rel="noopener noreferrer" onClick={() => report("whatsapp")}>
            <MessageCircle className="size-4" aria-hidden />
            WhatsApp
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={emailHref(title, url)} onClick={() => report("email")}>
            <Mail className="size-4" aria-hidden />
            Email
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
