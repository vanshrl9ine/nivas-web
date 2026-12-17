import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

import { jpegCard, OG_MAX_BYTES, ogNotFound, photoDataUrl, textCard } from "./og-image";

/** A noisy photo: the worst case for JPEG size. */
async function noisyPhoto(width: number, height: number): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 7919 + (i % 251) * 13) % 256;
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("share images (FE1-15)", () => {
  it("renders a photo card as a 1200×630 JPEG under 300 KB, noindex", async () => {
    const photo = `data:image/jpeg;base64,${(await noisyPhoto(1200, 630)).toString("base64")}`;
    const response = await jpegCard({ eyebrow: "₹47,000/month", title: "2 BHK Apartment for rent", subtitle: "Koramangala, Bengaluru", photo });
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.byteLength).toBeLessThan(OG_MAX_BYTES);
    const meta = await sharp(bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1200, 630]);
  }, 30_000);

  it("renders a text card as a small 1200×630 PNG", async () => {
    const response = textCard({ title: "Flats for Rent in Koramangala, Bengaluru", subtitle: "14 homes" });
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.byteLength).toBeLessThan(OG_MAX_BYTES);
    const meta = await sharp(bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 1200, 630]);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  }, 30_000);

  it("fetches photos only from the configured image hosts", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NIVAS_IMAGE_HOSTS", "media.nivas.in");
    expect(await photoDataUrl("https://evil.example/a.jpg")).toBeNull();
    expect(await photoDataUrl("http://169.254.169.254/latest")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(
      new Response(new Uint8Array(await noisyPhoto(320, 240)), { headers: { "Content-Type": "image/jpeg" } }),
    );
    const data = await photoDataUrl("https://media.nivas.in/b1/og.jpg");
    expect(data?.startsWith("data:image/jpeg;base64,")).toBe(true);
    const meta = await sharp(Buffer.from(data!.split(",")[1], "base64")).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 630]);

    fetchMock.mockResolvedValueOnce(new Response("<html>", { headers: { "Content-Type": "text/html" } }));
    expect(await photoDataUrl("https://media.nivas.in/b1/1.jpg")).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await photoDataUrl("https://media.nivas.in/b1/2.jpg")).toBeNull();
  }, 30_000);

  it("answers 404 for pages without a share image", () => {
    const response = ogNotFound();
    expect(response.status).toBe(404);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  });
});
