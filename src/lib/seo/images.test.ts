import { describe, expect, it } from "vitest";

import { imageHosts, isOptimisableImage, remotePatternsFor } from "./images";

const ENV = { NIVAS_IMAGE_HOSTS: "media.nivas.in, http://localhost:9110 ,bad host,ftp://x.y" };

describe("image hosts", () => {
  it("parses hosts with optional scheme and port", () => {
    expect(imageHosts(ENV)).toEqual([
      { protocol: "https", hostname: "media.nivas.in", port: "" },
      { protocol: "http", hostname: "localhost", port: "9110" },
    ]);
    expect(remotePatternsFor(ENV)[0]).toEqual({ protocol: "https", hostname: "media.nivas.in", port: "", pathname: "/**" });
    expect(imageHosts({})).toEqual([]);
  });

  it("optimises only listed hosts", () => {
    expect(isOptimisableImage("https://media.nivas.in/a/1.jpg", ENV)).toBe(true);
    expect(isOptimisableImage("http://localhost:9110/__img/x/1.jpg", ENV)).toBe(true);
    expect(isOptimisableImage("http://media.nivas.in/a/1.jpg", ENV)).toBe(false);
    expect(isOptimisableImage("https://images.unsplash.com/x", ENV)).toBe(false);
    expect(isOptimisableImage("/relative.jpg", ENV)).toBe(false);
  });
});
