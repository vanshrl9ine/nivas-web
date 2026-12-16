import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Pager, pageWindow } from "./pager";

const hrefFor = (n: number) => (n === 1 ? "/rent/flats-in-pune" : `/rent/flats-in-pune?page=${n}`);

describe("pageWindow", () => {
  it("keeps the ends and two either side, with gaps", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, null, 5]);
    expect(pageWindow(10, 20)).toEqual([1, null, 8, 9, 10, 11, 12, null, 20]);
    expect(pageWindow(20, 20)).toEqual([1, null, 18, 19, 20]);
  });
});

describe("anchor pager", () => {
  it("renders real links, with page 1 as the clean URL", () => {
    const markup = renderToStaticMarkup(createElement(Pager, { page: 2, total: 3, hrefFor }));
    expect(markup).toContain('href="/rent/flats-in-pune"');
    expect(markup).toContain('href="/rent/flats-in-pune?page=3"');
    expect(markup).not.toContain("page=1");
    expect(markup).toContain('rel="prev"');
    expect(markup).toContain('rel="next"');
    expect(markup).toMatch(/aria-current="page"[^>]*>2</);
  });

  it("renders nothing for a single page", () => {
    expect(renderToStaticMarkup(createElement(Pager, { page: 1, total: 1, hrefFor }))).toBe("");
  });
});
