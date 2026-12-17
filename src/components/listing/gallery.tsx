"use client";

import Image from "next/image";
import { useState } from "react";
import { ImageOff } from "lucide-react";

/** One photo as the server prepared it: alt text and whether next/image may optimise it. */
export interface GalleryImage {
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  /** True when the host is outside NIVAS_IMAGE_HOSTS: render as is. */
  unoptimized: boolean;
}

/**
 * The photo gallery. Photo 1 is in the server HTML and preloaded (the page's
 * LCP element, tech-design §7.6); thumbnails switch the main photo.
 */
export function Gallery({ images }: { images: GalleryImage[] }) {
  const [active, setActive] = useState(0);
  const current = images[active] ?? images[0];

  return (
    <div className="space-y-2">
      <div className="relative aspect-[3/2] overflow-hidden rounded-lg bg-muted">
        {current ? (
          <Image
            key={current.url}
            src={current.url}
            alt={current.alt}
            fill
            sizes="(min-width: 1024px) 800px, 100vw"
            className="object-cover"
            preload={active === 0}
            unoptimized={current.unoptimized}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-10" aria-hidden />
            <span className="sr-only">No photos yet</span>
          </div>
        )}
      </div>

      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {images.map((image, index) => (
            <button
              key={image.url}
              type="button"
              aria-label={`Show photo ${index + 1} of ${images.length}`}
              aria-pressed={index === active}
              onClick={() => setActive(index)}
              className={`relative size-16 shrink-0 overflow-hidden rounded border-2 ${
                index === active ? "border-primary" : "border-transparent"
              }`}
            >
              <Image
                src={image.url}
                alt=""
                fill
                sizes="64px"
                className="object-cover"
                unoptimized={image.unoptimized}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
