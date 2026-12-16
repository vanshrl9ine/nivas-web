/**
 * Photos in the listing form (F-13): the checks made before a file is sent,
 * the readable message for every refusal, and the list the form keeps.
 *
 * The server checks everything again after the upload (magic bytes,
 * dimensions); these checks only save the seller a wasted upload and give
 * them the reason straight away.
 */
import type { ImagePayload, ImageResponse, MediaConfig, UploadRejection } from "@/lib/api/types";

export const PHOTO_GUIDANCE = "Add at least 3 photos. The first one is the cover.";

/** What the quality score nudges towards; publishing needs only one. */
export const RECOMMENDED_PHOTOS = 3;

/** Used until `GET /media/config` answers, and if it never does. */
export const DEFAULT_MEDIA_CONFIG: MediaConfig = {
  enabled: false,
  maxBytes: 10 * 1024 * 1024,
  minWidth: 800,
  minHeight: 600,
  maxPerListing: 20,
  types: ["image/jpeg", "image/png", "image/webp"],
};

/** One photo in the form: a pasted link, or a file being uploaded. */
export type PhotoItem = LinkPhoto | UploadPhoto;

export interface LinkPhoto {
  key: string;
  source: "link";
  url: string;
  caption?: string | null;
  width?: number | null;
  height?: number | null;
}

export type UploadState = "checking" | "uploading" | "processing" | "ready" | "failed";

export interface UploadPhoto {
  key: string;
  source: "upload";
  /** The file's name, shown while it uploads and in messages. */
  name: string;
  state: UploadState;
  /** 0–1 while the bytes go up. */
  progress: number;
  /** The upload id; what the listing attaches once READY. */
  mediaId: string | null;
  /** A local preview until the derivatives exist, then the 320 px one. */
  thumbnail: string | null;
  /** The 1600 px derivative once READY. */
  url: string | null;
  error: string | null;
  /**
   * Where to pick up on retry: the file never got to processing (start again
   * with a new upload), or it did and only the status check gave up.
   */
  retryFrom: "start" | "status" | null;
}

let counter = 0;

/** A key for a new photo row; stable across reorders. */
export function photoKey(): string {
  counter += 1;
  return `photo-${Date.now().toString(36)}-${counter}`;
}

export function linkPhoto(url: string): LinkPhoto {
  return { key: photoKey(), source: "link", url };
}

/** The photos of a listing being edited, as links (they are already attached). */
export function photosFromListing(images: readonly ImageResponse[]): PhotoItem[] {
  return [...images]
    .sort((a, b) => a.position - b.position)
    .map((image) => ({
      key: photoKey(),
      source: "link",
      url: image.url,
      caption: image.caption,
      width: image.width,
      height: image.height,
    }));
}

/** A photo row that would be sent with the listing (empty link rows are not). */
export function isSent(photo: PhotoItem): boolean {
  return photo.source === "link" ? photo.url.trim() !== "" : photo.state === "ready";
}

/** The `images[]` of the listing request: `{mediaId}` or `{url}`, never both. */
export function imagesPayload(photos: readonly PhotoItem[]): ImagePayload[] {
  return photos.filter(isSent).map((photo) =>
    photo.source === "link"
      ? {
          url: photo.url.trim(),
          caption: photo.caption ?? null,
          width: photo.width ?? null,
          height: photo.height ?? null,
        }
      : { mediaId: photo.mediaId ?? undefined, caption: null },
  );
}

/** Rows on screen, by the index the API uses for `images[N]` errors. */
export function sentRows(photos: readonly PhotoItem[]): number[] {
  return photos.flatMap((photo, row) => (isSent(photo) ? [row] : []));
}

/** Why the form cannot be saved yet because of its photos, or null. */
export function photosBlockingSave(photos: readonly PhotoItem[]): string | null {
  const uploads = photos.filter((photo): photo is UploadPhoto => photo.source === "upload");
  if (uploads.some((photo) => photo.state === "failed")) {
    return "Some photos did not upload. Retry or remove them, then save.";
  }
  if (uploads.some((photo) => photo.state !== "ready")) {
    return "Wait for your photos to finish uploading, then save.";
  }
  return null;
}

// -- order ---------------------------------------------------------------------

/** Moves one photo; out-of-range targets are clamped. */
export function movePhoto<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return [...list];
  const target = Math.max(0, Math.min(list.length - 1, to));
  if (target === from) return [...list];
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next;
}

/** The cover is the first photo. */
export function makeCover<T>(list: readonly T[], index: number): T[] {
  return movePhoto(list, index, 0);
}

/** What a screen reader hears after a move. */
export function positionLabel(index: number, total: number): string {
  return index === 0
    ? `Photo is now the cover, 1 of ${total}.`
    : `Photo moved to ${index + 1} of ${total}.`;
}

// -- checks before upload ------------------------------------------------------

export type SniffedType = "image/jpeg" | "image/png" | "image/webp" | "heic" | "unknown";

/** Reads the file's first bytes; the declared type comes from the file name. */
export function sniffImageType(bytes: Uint8Array): SniffedType {
  const at = (index: number) => bytes[index] ?? -1;
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.slice(start, start + length));

  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => at(index) === value)
  ) {
    return "image/png";
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  // ISO base media: "....ftyp" then a brand; HEIC/HEIF photos from phones.
  if (
    ascii(4, 4) === "ftyp" &&
    /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif)$/.test(ascii(8, 4))
  ) {
    return "heic";
  }
  return "unknown";
}

/** How many bytes `sniffImageType` needs. */
export const SNIFF_BYTES = 12;

export type PhotoRefusal =
  | "file_too_large"
  | "unsupported_type"
  | "heic"
  | "too_small"
  | "too_many_pixels"
  | "corrupt"
  | "too_many_photos"
  | "upload_quota"
  | "uploads_disabled"
  | "upload_missing"
  | "upload_failed"
  | "processing_timeout";

const MEGABYTE = 1024 * 1024;

function megabytes(bytes: number): string {
  return `${Math.round(bytes / MEGABYTE)} MB`;
}

/** One sentence per refusal, naming the photo where there is one. */
export function refusalMessage(
  refusal: PhotoRefusal,
  config: MediaConfig = DEFAULT_MEDIA_CONFIG,
  name?: string,
): string {
  const photo = name ? `“${name}”` : "This photo";
  switch (refusal) {
    case "file_too_large":
      return `${photo} is larger than ${megabytes(config.maxBytes)}. Choose a smaller photo.`;
    case "unsupported_type":
      return `${photo} is not a JPEG, PNG or WebP photo.`;
    case "heic":
      return `${photo} is an HEIC photo, which we can't read. Share it as JPEG, or set the camera to "Most Compatible", and try again.`;
    case "too_small":
      return `${photo} is too small. Photos must be at least ${config.minWidth} × ${config.minHeight} pixels.`;
    case "too_many_pixels":
      return `${photo} is too large to process. Use a photo under 40 megapixels.`;
    case "corrupt":
      return `${photo} could not be read. Try another copy of it.`;
    case "too_many_photos":
      return `A listing can have up to ${config.maxPerListing} photos.`;
    case "upload_quota":
      return "You have uploaded a lot of photos recently. Try again in an hour.";
    case "uploads_disabled":
      return "Photo uploads are switched off right now. Paste links to your photos instead.";
    case "upload_missing":
      return `${photo} did not finish uploading. Retry it.`;
    case "processing_timeout":
      return `${photo} is taking longer than usual to process. Retry in a moment.`;
    case "upload_failed":
    default:
      return `${photo} did not upload. Check your connection and retry.`;
  }
}

/** The message for a REJECTED upload's reason. */
export function rejectionRefusal(reason: UploadRejection | null): PhotoRefusal {
  return reason ?? "corrupt";
}

/** The API error codes of the media endpoints, as refusals. */
export function errorRefusal(code: string | null | undefined): PhotoRefusal {
  switch (code) {
    case "unsupported_type":
    case "file_too_large":
    case "upload_quota":
    case "uploads_disabled":
    case "upload_missing":
      return code;
    default:
      return "upload_failed";
  }
}

export interface FileFacts {
  name: string;
  sizeBytes: number;
  /** From the first bytes, not the name. */
  sniffed: SniffedType;
  /** Null when the browser could not decode it (it may still be fine). */
  width: number | null;
  height: number | null;
}

/** The first reason to refuse a file before uploading it, or null. */
export function precheck(file: FileFacts, config: MediaConfig): PhotoRefusal | null {
  if (file.sniffed === "heic") return "heic";
  if (file.sniffed === "unknown" || !config.types.includes(file.sniffed)) return "unsupported_type";
  if (file.sizeBytes > config.maxBytes) return "file_too_large";
  if (file.width !== null && file.height !== null) {
    // Either orientation: a portrait photo is 600 × 800.
    const long = Math.max(file.width, file.height);
    const short = Math.min(file.width, file.height);
    if (
      long < Math.max(config.minWidth, config.minHeight) ||
      short < Math.min(config.minWidth, config.minHeight)
    ) {
      return "too_small";
    }
  }
  return null;
}

/**
 * How many of the chosen files fit, given the photos already on the listing.
 * The rest are not added, with one message.
 */
export function roomFor(chosen: number, current: number, config: MediaConfig): number {
  return Math.max(0, Math.min(chosen, config.maxPerListing - current));
}
