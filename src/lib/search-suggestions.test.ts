import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlaceSuggestion, SearchCriteria, SearchSuggestions } from "@/lib/api/types";

import {
  homesLabel,
  type SearchOption,
  searchForOption,
  splitMatch,
  stillMatches,
  suggestionLoader,
  suggestionOptions,
} from "./search-suggestions";

const koramangala: PlaceSuggestion = {
  type: "LOCALITY",
  name: "Koramangala",
  city: "Bengaluru",
  citySlug: "bengaluru",
  localitySlug: "bengaluru-koramangala",
  localityUrlSlug: "koramangala",
  listings: 12,
};
const pune: PlaceSuggestion = {
  type: "CITY",
  name: "Pune",
  city: "Pune",
  citySlug: "pune",
  localitySlug: null,
  localityUrlSlug: null,
  listings: null,
};
const text = (value: string, city: string | null = null) => ({ text: value, propertyId: null, city });

describe("suggestionOptions", () => {
  it("lists localities, then cities, then at most four different texts", () => {
    const options = suggestionOptions({
      places: [pune, koramangala],
      suggestions: [text("2 BHK in A"), text("2 bhk in a "), text("B"), text("C"), text("D"), text("E")],
    });
    expect(options.map((o) => [o.kind, "place" in o ? o.place.name : "text" in o && o.text])).toEqual([
      ["locality", "Koramangala"],
      ["city", "Pune"],
      ["home", "2 BHK in A"],
      ["home", "B"],
      ["home", "C"],
      ["home", "D"],
    ]);
  });

  it("still offers the texts of an API that knows no places yet", () => {
    expect(suggestionOptions({ suggestions: [text("B")] } as unknown as SearchSuggestions)).toEqual([
      { kind: "home", text: "B", city: null },
    ]);
  });

  const names = (options: SearchOption[]) =>
    options.map((o) => ("place" in o ? o.place.name : "text" in o && o.text));

  it("leaves out a text that only repeats a place already offered", () => {
    const answer = {
      places: [koramangala],
      suggestions: [text("KORAMANGALA "), text("Kondapur"), text("Koramangala 2 BHK")],
    };
    expect(names(suggestionOptions(answer))).toEqual(["Koramangala", "Kondapur", "Koramangala 2 BHK"]);
  });

  it("offers one city only when asked to, by its name or slug", () => {
    const baner = { ...koramangala, name: "Baner", city: "Pune", citySlug: "pune", localitySlug: "pune-baner" };
    const answer = {
      places: [pune, koramangala, baner],
      suggestions: [text("B in Pune", "Pune"), text("B in Bengaluru", "Bengaluru"), text("B")],
    };
    for (const city of ["Pune", "pune"]) {
      expect(names(suggestionOptions(answer, city)), city).toEqual(["Baner", "Pune", "B in Pune", "B"]);
    }
    expect(names(suggestionOptions(answer))).toHaveLength(6);
  });
});

describe("searchForOption", () => {
  const current: SearchCriteria = {
    q: "kor",
    city: "Pune",
    localitySlugs: ["pune-baner"],
    listingType: "RENT",
    maxPrice: 40000,
    bedrooms: [2],
    lat: 18.5,
    lon: 73.8,
    radiusKm: 5,
    polygon: "1,1;2,2;3,3",
    sort: "DISTANCE",
    page: 3,
  };
  const kept = { listingType: "RENT", maxPrice: 40000, bedrooms: [2] };

  it("a locality becomes a filter; the text, the old place and the page go", () => {
    expect(searchForOption({ kind: "locality", place: koramangala }, current)).toEqual({
      ...kept,
      city: "Bengaluru",
      localitySlugs: ["bengaluru-koramangala"],
    });
  });

  it("a city drops the locality too, and keeps an order that still makes sense", () => {
    expect(searchForOption({ kind: "city", place: pune }, { ...current, sort: "PRICE_ASC" })).toEqual({
      ...kept,
      city: "Pune",
      sort: "PRICE_ASC",
    });
  });

  it("a text is searched for without the old place or area, in the city it names when the search was in another", () => {
    expect(searchForOption({ kind: "home", text: "2 BHK in Baner", city: "pune" }, current)).toEqual({
      ...kept,
      q: "2 BHK in Baner",
      city: "Pune",
    });
    expect(
      searchForOption({ kind: "home", text: "2 BHK in Koramangala", city: "Bengaluru" }, current),
    ).toEqual({ ...kept, q: "2 BHK in Koramangala", city: "Bengaluru" });
    expect(searchForOption({ kind: "home", text: "B", city: "Pune" }, {})).toEqual({ q: "B" });
  });

  it("a text chosen in a near-me search leaves the point, which names no city", () => {
    const nearMe: SearchCriteria = { lat: 18.5, lon: 73.8, radiusKm: 5, sort: "DISTANCE" };
    const option: SearchOption = { kind: "home", text: "2 BHK in Koramangala", city: "Bengaluru" };
    expect(searchForOption(option, nearMe)).toEqual({ q: "2 BHK in Koramangala" });
    expect(searchForOption(option, { ...nearMe, sort: "PRICE_ASC" }).sort).toBe("PRICE_ASC");
  });

  it("a recent search replaces the current one", () => {
    const recent = { label: "x", href: "/search?q=villa&city=Pune" };
    expect(searchForOption({ kind: "recent", recent }, current)).toEqual({ q: "villa", city: "Pune" });
  });
});

describe("labels", () => {
  it("counts homes only when there are some", () => {
    expect([null, 0, 1, 1200].map(homesLabel)).toEqual([null, null, "1 home", "1,200 homes"]);
  });

  it("splits a name around the typed text, whatever its case", () => {
    expect(splitMatch("HSR Layout", "hsr  l")).toEqual(["", "HSR L", "ayout"]);
    expect(splitMatch("Koramangala", "mang")).toEqual(["Kora", "mang", "ala"]);
    expect(splitMatch("Bengaluru", "bangalore")).toBeNull();
    expect(splitMatch("Pune", " ")).toBeNull();
    expect(splitMatch("İzmir Road", "road")).toBeNull();
  });
});

describe("suggestionLoader", () => {
  const answer: SearchSuggestions = { places: [koramangala], suggestions: [] };
  const options: SearchOption[] = [{ kind: "locality", place: koramangala }];

  const onSlow = vi.fn();

  beforeEach(() => {
    onSlow.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => void vi.useRealTimers());

  it("asks once typing pauses, from two characters, and never twice for an answered text", async () => {
    const request = vi.fn(async () => answer);
    const onAnswer = vi.fn();
    const { load } = suggestionLoader(request);
    load("k", {}, onAnswer, onSlow);
    expect(onAnswer).toHaveBeenLastCalledWith([]);
    load("ko", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(100);
    load("kor ", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(149);
    expect(request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledExactlyOnceWith("kor", undefined, expect.any(AbortSignal));
    expect(onAnswer).toHaveBeenLastCalledWith(options);

    onAnswer.mockClear();
    load("KOR", {}, onAnswer, onSlow);
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(options);
    load("kor", { city: "Pune" }, onAnswer, onSlow);
    load("x".repeat(81), {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(1000);
    expect(request, "the scoped text was replaced before it was asked").toHaveBeenCalledTimes(1);
  });

  it("drops the answer to an older text, and to a cancelled one", async () => {
    const answers: ((value: SearchSuggestions) => void)[] = [];
    const signals: AbortSignal[] = [];
    const { load, cancel } = suggestionLoader((_q, _city, signal) => {
      signals.push(signal!);
      return new Promise((resolve) => answers.push(resolve));
    });
    const onAnswer = vi.fn();
    load("ko", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    load("kor", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
    answers[1](answer);
    answers[0]({ places: [pune], suggestions: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(options);

    load("pune", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    cancel();
    answers[2](answer);
    await vi.advanceTimersByTimeAsync(0);
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it("answers a failure with nothing, and asks again next time", async () => {
    const request = vi.fn(async () => answer).mockRejectedValueOnce(new Error("429"));
    const onAnswer = vi.fn();
    const { load } = suggestionLoader(request);
    load("kor", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    expect(onAnswer).toHaveBeenLastCalledWith([]);
    load("kor", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    expect(onAnswer).toHaveBeenLastCalledWith(options);
  });

  it("asks for the given city first, and offers only that city when told to", async () => {
    const request = vi.fn(async () => ({ places: [pune, koramangala], suggestions: [] }));
    const onAnswer = vi.fn();
    const { load } = suggestionLoader(request);
    load("ko", { city: "Bengaluru" }, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    expect(request).toHaveBeenLastCalledWith("ko", "Bengaluru", expect.any(AbortSignal));
    expect(onAnswer).toHaveBeenLastCalledWith([...options, { kind: "city", place: pune }]);
    load("ko", { city: "Bengaluru", cityOnly: true }, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    expect(onAnswer).toHaveBeenLastCalledWith(options);
  });

  it("changes nothing while the list is held; the late answer comes on release", async () => {
    const onAnswer = vi.fn();
    const { load, hold } = suggestionLoader(async () => answer);
    load("kor", {}, onAnswer, onSlow);
    hold(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onAnswer).not.toHaveBeenCalled();
    expect(onSlow).not.toHaveBeenCalled();
    hold(true);
    expect(onAnswer).not.toHaveBeenCalled();
    hold(false);
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(options);
    hold(false);
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it("typing again releases a held list, and drops what it was waiting to show", async () => {
    const onAnswer = vi.fn();
    const { load, hold, cancel } = suggestionLoader(async (q) =>
      q === "pune" ? { places: [pune], suggestions: [] } : answer,
    );
    load("kor", {}, onAnswer, onSlow);
    hold(true);
    await vi.advanceTimersByTimeAsync(150);
    load("pune", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(150);
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith([{ kind: "city", place: pune }]);

    load("ban", {}, onAnswer, onSlow);
    hold(true);
    await vi.advanceTimersByTimeAsync(150);
    cancel();
    hold(false);
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it("says when an answer is slow, and gives up on it in the end", async () => {
    let signal: AbortSignal | undefined;
    const onAnswer = vi.fn();
    const { load } = suggestionLoader((_q, _city, given) => {
      signal = given;
      return new Promise(() => {});
    });
    load("baner", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(499);
    expect(onSlow).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onSlow).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2499);
    expect(onAnswer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith([]);
    expect(signal!.aborted).toBe(true);
  });

  it("is not slow once answered", async () => {
    const { load } = suggestionLoader(async () => answer);
    const onAnswer = vi.fn();
    load("kor", {}, onAnswer, onSlow);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onSlow).not.toHaveBeenCalled();
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });
});

describe("stillMatches", () => {
  it("keeps what has the new text in its name", () => {
    const place: SearchOption = { kind: "locality", place: koramangala };
    const home: SearchOption = { kind: "home", text: "2 BHK in Koramangala", city: null };
    expect([place, home].map((option) => stillMatches(option, "kora"))).toEqual([true, true]);
    expect([place, home].map((option) => stillMatches(option, "baner"))).toEqual([false, false]);
    expect(stillMatches({ kind: "clear-recent" }, "clear")).toBe(false);
  });
});
