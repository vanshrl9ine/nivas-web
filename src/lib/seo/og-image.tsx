import "server-only";

import { ImageResponse } from "next/og";
import sharp from "sharp";

import { isOptimisableImage } from "./images";

/**
 * Generated share images (FE1-15, F-21): 1200×630, under 300 KB, text from
 * fields only (never the seller's name, phone or free text) and the Nivas
 * mark. A listing card puts its photo behind the text and is sent as JPEG
 * (a photo as PNG is far over budget); hubs and landings are text-only PNGs.
 *
 * Every response says `X-Robots-Tag: noindex`: the image is for link previews,
 * not image search.
 */

export const OG_SIZE = { width: 1200, height: 630 } as const;
/** Link-preview crawlers (WhatsApp in particular) give up on larger images. */
export const OG_MAX_BYTES = 300 * 1024;
/** ISR for every generated share image: a day. */
export const OG_REVALIDATE = 86400;

const PHOTO_TIMEOUT_MS = 2500;
/** Larger source photos are not fetched at all: the derivative is ~200 KB. */
const PHOTO_MAX_BYTES = 6 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const BRAND = "#0f766e";
const INK = "#0b1f1c";

export interface OgCard {
  /** Small line above the title, e.g. the price. */
  eyebrow?: string | null;
  title: string;
  subtitle?: string | null;
  /** A data URL of the background photo (from `photoDataUrl`); text-only without one. */
  photo?: string | null;
}

/**
 * A photo for the card as a data URL, fetched only from the configured image
 * hosts (`NIVAS_IMAGE_HOSTS`, so the server never fetches an arbitrary URL)
 * with a short timeout and a size cap, resized to 1200×630. Null on any
 * problem: the card is then text-only.
 */
export async function photoDataUrl(src: string | null | undefined): Promise<string | null> {
  if (!src || !isOptimisableImage(src, { NIVAS_IMAGE_HOSTS: process.env.NIVAS_IMAGE_HOSTS })) return null;
  try {
    const response = await fetch(src, {
      signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS),
      redirect: "error",
      next: { revalidate: OG_REVALIDATE },
    });
    const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const length = Number(response.headers.get("content-length") ?? "0");
    if (!response.ok || !PHOTO_TYPES.has(type) || length > PHOTO_MAX_BYTES) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > PHOTO_MAX_BYTES) return null;
    const resized = await sharp(bytes)
      .resize(OG_SIZE.width, OG_SIZE.height, { fit: "cover" })
      .jpeg({ quality: 80 })
      .toBuffer();
    return `data:image/jpeg;base64,${resized.toString("base64")}`;
  } catch {
    return null;
  }
}

function card({ eyebrow, title, subtitle, photo }: OgCard) {
  const onPhoto = Boolean(photo);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        background: onPhoto ? INK : "linear-gradient(135deg, #ecfdf5 0%, #ccfbf1 100%)",
        color: onPhoto ? "#ffffff" : INK,
        fontFamily: "Geist",
      }}
    >
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- satori renders plain <img> only
        <img src={photo} alt="" width={OG_SIZE.width} height={OG_SIZE.height} style={{ position: "absolute", top: 0, left: 0 }} />
      )}
      {photo && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: OG_SIZE.width,
            height: OG_SIZE.height,
            display: "flex",
            background: "linear-gradient(180deg, rgba(0,0,0,0) 30%, rgba(0,0,0,0.78) 100%)",
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: OG_SIZE.width,
          height: OG_SIZE.height,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          padding: "56px 64px",
          gap: 12,
        }}
      >
        {eyebrow && <div style={{ fontSize: 56, letterSpacing: -1 }}>{eyebrow}</div>}
        <div style={{ fontSize: eyebrow ? 44 : 64, lineHeight: 1.15, letterSpacing: -1, maxWidth: 1050 }}>{title}</div>
        {subtitle && <div style={{ fontSize: 34, opacity: 0.85 }}>{subtitle}</div>}
      </div>
      <div
        style={{
          position: "absolute",
          top: 48,
          left: 64,
          display: "flex",
          alignItems: "center",
          gap: 14,
          fontSize: 36,
          color: onPhoto ? "#ffffff" : BRAND,
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            background: BRAND,
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 30,
          }}
        >
          N
        </div>
        Nivas
      </div>
    </div>
  );
}

const HEADERS = { "X-Robots-Tag": "noindex" } as const;

/** A text-only card as PNG (small: flat colours compress well). */
export function textCard(input: Omit<OgCard, "photo">): Response {
  return new ImageResponse(card(input), { ...OG_SIZE, headers: HEADERS });
}

/**
 * A card as JPEG under `OG_MAX_BYTES`, stepping the quality down until it
 * fits (a photo card is ~100–200 KB at 80).
 */
export async function jpegCard(input: OgCard): Promise<Response> {
  const png = Buffer.from(await new ImageResponse(card(input), OG_SIZE).arrayBuffer());
  let jpeg: Buffer = png;
  for (const quality of [82, 70, 58, 45]) {
    jpeg = await sharp(png).jpeg({ quality, mozjpeg: true }).toBuffer();
    if (jpeg.byteLength <= OG_MAX_BYTES) break;
  }
  return new Response(new Uint8Array(jpeg), { headers: { ...HEADERS, "Content-Type": "image/jpeg" } });
}

/** The answer for a page that has no share image (unknown, closed or moved): a plain 404. */
export function ogNotFound(): Response {
  return new Response("Not found", { status: 404, headers: { ...HEADERS, "Content-Type": "text/plain" } });
}
