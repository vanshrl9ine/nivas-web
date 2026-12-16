import { describe, expect, it } from "vitest";

import type { ImageResponse } from "@/lib/api/types";
import {
  DEFAULT_MEDIA_CONFIG,
  PHOTO_GUIDANCE,
  errorRefusal,
  imagesPayload,
  linkPhoto,
  makeCover,
  movePhoto,
  photosBlockingSave,
  photosFromListing,
  positionLabel,
  precheck,
  refusalMessage,
  rejectionRefusal,
  roomFor,
  sentRows,
  sniffImageType,
  type FileFacts,
  type PhotoItem,
  type UploadPhoto,
} from "./media";

const config = { ...DEFAULT_MEDIA_CONFIG, enabled: true };

function bytes(...values: (number | string)[]): Uint8Array {
  const out: number[] = [];
  for (const value of values) {
    if (typeof value === "number") out.push(value);
    else out.push(...Array.from(value, (char) => char.charCodeAt(0)));
  }
  return new Uint8Array(out);
}

function upload(changes: Partial<UploadPhoto> = {}): UploadPhoto {
  return {
    key: `u-${Math.random()}`,
    source: "upload",
    name: "room.jpg",
    state: "ready",
    progress: 1,
    mediaId: "upload-1",
    thumbnail: "http://media/m/upload-1/320.jpg",
    url: "http://media/m/upload-1/1600.jpg",
    error: null,
    retryFrom: null,
    ...changes,
  };
}

const facts = (changes: Partial<FileFacts> = {}): FileFacts => ({
  name: "room.jpg",
  sizeBytes: 2 * 1024 * 1024,
  sniffed: "image/jpeg",
  width: 1600,
  height: 1200,
  ...changes,
});

describe("sniffImageType", () => {
  it("knows JPEG, PNG and WebP by their first bytes", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0))).toBe(
      "image/png",
    );
    expect(sniffImageType(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("image/webp");
  });

  it("recognises HEIC so the seller gets the HEIC message", () => {
    expect(sniffImageType(bytes(0, 0, 0, 0x18, "ftyp", "heic"))).toBe("heic");
    expect(sniffImageType(bytes(0, 0, 0, 0x18, "ftyp", "mif1"))).toBe("heic");
  });

  it("calls anything else unknown, whatever its name says (a renamed .exe)", () => {
    expect(sniffImageType(bytes("MZ", 0x90, 0, 3, 0, 0, 0))).toBe("unknown");
    expect(sniffImageType(new Uint8Array())).toBe("unknown");
  });
});

describe("precheck", () => {
  it("passes a normal photo, landscape or portrait", () => {
    expect(precheck(facts(), config)).toBeNull();
    expect(precheck(facts({ width: 600, height: 800 }), config)).toBeNull();
  });

  it("refuses HEIC, other types, files over the limit and small images", () => {
    expect(precheck(facts({ sniffed: "heic" }), config)).toBe("heic");
    expect(precheck(facts({ sniffed: "unknown" }), config)).toBe("unsupported_type");
    expect(precheck(facts({ sizeBytes: 11 * 1024 * 1024 }), config)).toBe("file_too_large");
    expect(precheck(facts({ width: 400, height: 300 }), config)).toBe("too_small");
  });

  it("refuses a type the API does not take", () => {
    expect(precheck(facts({ sniffed: "image/webp" }), { ...config, types: ["image/jpeg"] })).toBe(
      "unsupported_type",
    );
  });

  it("leaves dimensions to the server when the browser could not read them", () => {
    expect(precheck(facts({ width: null, height: null }), config)).toBeNull();
  });
});

describe("refusalMessage", () => {
  it("says what was wrong in plain words, with the limits from the config", () => {
    expect(refusalMessage("file_too_large", config, "big.jpg")).toBe(
      "“big.jpg” is larger than 10 MB. Choose a smaller photo.",
    );
    expect(refusalMessage("unsupported_type", config, "setup.jpg")).toBe(
      "“setup.jpg” is not a JPEG, PNG or WebP photo.",
    );
    expect(refusalMessage("too_small", config)).toBe(
      "This photo is too small. Photos must be at least 800 × 600 pixels.",
    );
    expect(refusalMessage("heic", config, "IMG_1.HEIC")).toMatch(/HEIC photo.*JPEG/);
    expect(refusalMessage("too_many_photos", config)).toBe("A listing can have up to 20 photos.");
  });

  it("has a sentence for every refusal and never mentions storage or codes", () => {
    const refusals = [
      "file_too_large",
      "unsupported_type",
      "heic",
      "too_small",
      "too_many_pixels",
      "corrupt",
      "too_many_photos",
      "upload_quota",
      "uploads_disabled",
      "upload_missing",
      "upload_failed",
      "processing_timeout",
    ] as const;
    for (const refusal of refusals) {
      const message = refusalMessage(refusal, config, "a.jpg");
      expect(message).toMatch(/\.$/);
      expect(message).not.toMatch(/_|bucket|presign|S3|MinIO|\b4\d\d\b|\b5\d\d\b/i);
    }
  });

  it("maps API codes and rejection reasons to refusals", () => {
    expect(errorRefusal("file_too_large")).toBe("file_too_large");
    expect(errorRefusal("upload_quota")).toBe("upload_quota");
    expect(errorRefusal("internal_error")).toBe("upload_failed");
    expect(errorRefusal(undefined)).toBe("upload_failed");
    expect(rejectionRefusal("too_small")).toBe("too_small");
    expect(rejectionRefusal(null)).toBe("corrupt");
  });
});

describe("photo order", () => {
  it("moves a photo, clamping the target", () => {
    expect(movePhoto(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(movePhoto(["a", "b", "c"], 2, -5)).toEqual(["c", "a", "b"]);
    expect(movePhoto(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
    expect(movePhoto(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });

  it("makes a photo the cover by moving it first", () => {
    expect(makeCover(["a", "b", "c"], 2)).toEqual(["c", "a", "b"]);
  });

  it("announces the new position", () => {
    expect(positionLabel(0, 4)).toBe("Photo is now the cover, 1 of 4.");
    expect(positionLabel(2, 4)).toBe("Photo moved to 3 of 4.");
  });

  it("fits only as many new photos as the listing has room for", () => {
    expect(roomFor(3, 0, config)).toBe(3);
    expect(roomFor(3, 19, config)).toBe(1);
    expect(roomFor(1, 20, config)).toBe(0);
  });
});

describe("imagesPayload", () => {
  it("sends uploads by mediaId and links by url, never both, in order", () => {
    const photos: PhotoItem[] = [upload({ mediaId: "m-1" }), linkPhoto(" https://x.test/a.jpg ")];
    expect(imagesPayload(photos)).toEqual([
      { mediaId: "m-1", caption: null },
      { url: "https://x.test/a.jpg", caption: null, width: null, height: null },
    ]);
    for (const image of imagesPayload(photos)) {
      expect(Boolean(image.mediaId) !== Boolean(image.url)).toBe(true);
    }
  });

  it("leaves out empty link rows and unfinished uploads, and maps rows for errors", () => {
    const photos: PhotoItem[] = [
      linkPhoto(""),
      upload({ state: "processing" }),
      linkPhoto("https://x.test/b.jpg"),
      upload(),
    ];
    expect(imagesPayload(photos)).toHaveLength(2);
    expect(sentRows(photos)).toEqual([2, 3]);
  });

  it("keeps an edited listing's photos, their order, captions and sizes", () => {
    const images: ImageResponse[] = [
      { id: "2", url: "https://m/2.jpg", caption: null, position: 1, width: 1600, height: 1200 },
      { id: "1", url: "https://m/1.jpg", caption: "Hall", position: 0, width: null, height: null },
    ];
    expect(imagesPayload(photosFromListing(images))).toEqual([
      { url: "https://m/1.jpg", caption: "Hall", width: null, height: null },
      { url: "https://m/2.jpg", caption: null, width: 1600, height: 1200 },
    ]);
  });
});

describe("photosBlockingSave", () => {
  it("waits for uploads, asks for failed ones to be retried or removed", () => {
    expect(photosBlockingSave([upload(), linkPhoto("https://x.test/a.jpg")])).toBeNull();
    expect(photosBlockingSave([upload({ state: "uploading" })])).toMatch(/finish/);
    expect(photosBlockingSave([upload({ state: "failed" })])).toMatch(/Retry or remove/);
  });
});

it("uses the guidance copy from the product design", () => {
  expect(PHOTO_GUIDANCE).toBe("Add at least 3 photos. The first one is the cover.");
});
