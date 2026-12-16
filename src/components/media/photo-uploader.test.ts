import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DEFAULT_MEDIA_CONFIG, linkPhoto, type PhotoItem, type UploadPhoto } from "@/lib/media";

import { PhotoUploader } from "./photo-uploader";

const config = { ...DEFAULT_MEDIA_CONFIG, enabled: true };

function upload(changes: Partial<UploadPhoto>): UploadPhoto {
  return {
    key: `u-${changes.name}`,
    source: "upload",
    name: "room.jpg",
    state: "ready",
    progress: 1,
    mediaId: "upload-1",
    thumbnail: "http://localhost:9102/__img/m/upload-1/320.jpg",
    url: "http://localhost:9102/__img/m/upload-1/1600.jpg",
    error: null,
    retryFrom: null,
    ...changes,
  };
}

function render(photos: PhotoItem[], errors: Record<string, string> = {}, maxPerListing = 20) {
  return renderToStaticMarkup(
    createElement(PhotoUploader, {
      config: { ...config, maxPerListing },
      photos,
      onPhotosChange: () => {},
      errors,
    }),
  );
}

function visibleText(markup: string): string {
  return markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("PhotoUploader (FE2-12)", () => {
  it("shows the guidance, the limits and both pickers, gallery first", () => {
    const markup = render([]);
    expect(markup).toContain("Add at least 3 photos. The first one is the cover.");
    expect(visibleText(markup)).toContain("up to 10 MB each, at least 800 × 600 pixels");
    const inputs = markup.match(/<input[^>]*type="file"[^>]*>/g) ?? [];
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toContain("multiple");
    expect(inputs[0]).toContain('accept="image/*"');
    expect(inputs[1]).toContain('capture="environment"');
    expect(markup).toContain("Choose photos");
    expect(markup).toContain("Take a photo");
  });

  it("marks the first photo as the cover and offers make-cover on the others", () => {
    const markup = render([upload({ name: "a.jpg" }), upload({ name: "b.jpg" })]);
    expect(visibleText(markup)).toContain("Cover");
    expect(markup).not.toContain("Make photo 1 the cover");
    expect(markup).toContain("Make photo 2 the cover");
    expect(markup).toContain("Move photo 1 of 2");
    expect(markup).toContain('aria-describedby="photo-reorder-help"');
    expect(markup).toContain("Remove photo 2");
    expect(markup).toContain('src="http://localhost:9102/__img/m/upload-1/320.jpg"');
  });

  it("shows progress while uploading, and no in-progress words once ready", () => {
    const busy = render([upload({ name: "a.jpg", state: "uploading", progress: 0.42 })]);
    expect(visibleText(busy)).toContain("Uploading 42%");
    expect(busy).toContain('role="progressbar"');
    expect(busy).toContain('aria-valuenow="42"');
    expect(visibleText(render([upload({ name: "a.jpg", state: "processing" })]))).toMatch(
      /Processing/,
    );
    expect(visibleText(render([upload({ name: "a.jpg" })]))).not.toMatch(/processing|uploading/i);
  });

  it("shows a failed photo's message, with retry only when retrying can help", () => {
    const retryable = render([
      upload({
        name: "a.jpg",
        state: "failed",
        error: "“a.jpg” did not upload.",
        retryFrom: "start",
      }),
    ]);
    expect(retryable).toContain("did not upload.");
    expect(retryable).toContain("Retry photo 1");
    const refused = render([
      upload({ name: "b.jpg", state: "failed", error: "“b.jpg” is too small.", retryFrom: null }),
    ]);
    expect(refused).toContain("is too small.");
    expect(refused).not.toContain("Retry photo 1");
  });

  it("keeps pasted links editable rows, labelled like the link-only form", () => {
    const markup = render([linkPhoto("https://images.example/a.jpg"), upload({ name: "b.jpg" })], {
      "images.0": "Upload the photo instead of linking it",
    });
    expect(markup).toContain('aria-label="Photo 1 URL (cover)"');
    expect(markup).toContain('value="https://images.example/a.jpg"');
    expect(markup).toContain("Upload the photo instead of linking it");
    expect(markup).toContain('id="images.0-error"');
    expect(markup).toContain("Add a photo link");
  });

  it("stops taking photos at the listing's limit", () => {
    const markup = render([upload({ name: "a.jpg" })], {}, 1);
    expect(visibleText(markup)).toContain("1 of 1 photos");
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>.*?Choose photos/);
  });
});
