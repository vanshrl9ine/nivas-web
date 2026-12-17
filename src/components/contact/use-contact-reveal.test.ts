import { afterEach, describe, expect, it, vi } from "vitest";

const viewer = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/endpoints", () => ({ contactApi: { viewer } }));

import { askOwn } from "./use-contact-reveal";

describe("own listing check (PM-SELLER-10)", () => {
  afterEach(() => viewer.mockReset());

  it("asks GET /viewer once for the card, the bar and the report button together", async () => {
    viewer.mockResolvedValue({ own: true });
    const answers = await Promise.all([
      askOwn("u1:l1", "l1"),
      askOwn("u1:l1", "l1"),
      askOwn("u1:l1", "l1"),
    ]);
    expect(answers).toEqual([true, true, true]);
    expect(viewer).toHaveBeenCalledTimes(1);
  });

  it("asks again once the first answer is in, and per viewer and listing", async () => {
    viewer.mockResolvedValue({ own: false });
    await askOwn("u1:l1", "l1");
    await askOwn("u1:l1", "l1");
    await askOwn("u2:l1", "l1");
    expect(viewer).toHaveBeenCalledTimes(3);
  });

  it("lets a failed check be retried", async () => {
    viewer.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ own: true });
    await expect(askOwn("u1:l2", "l2")).rejects.toThrow("offline");
    await expect(askOwn("u1:l2", "l2")).resolves.toBe(true);
  });
});
