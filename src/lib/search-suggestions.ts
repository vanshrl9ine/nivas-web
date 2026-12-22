import { searchApi } from "@/lib/api/endpoints";
import type { PlaceSuggestion, SearchCriteria, SearchSuggestions } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import type { RecentSearch } from "@/lib/recent-searches";
import { criteriaFromSearchParams } from "@/lib/search-params";

/** What the search box can offer. */
export type SearchOption =
  | { kind: "locality" | "city"; place: PlaceSuggestion }
  | { kind: "home"; text: string; city: string | null }
  | { kind: "recent"; recent: RecentSearch }
  | { kind: "clear-recent" };

export const MIN_QUERY = 2;
/** The longest text the API takes. */
const MAX_QUERY = 80;
const MAX_HOMES = 4;
const DEBOUNCE_MS = 150;
/** How long the last list may stay for a new text, counted from the typing. */
const GRACE_MS = 500;
const TIMEOUT_MS = 3000;

/**
 * The answer as options in the order they are shown: localities, cities,
 * matching homes. With `onlyCity` (a name or slug), what is elsewhere is left
 * out: the API puts a city's places first and fills up with others'.
 */
export function suggestionOptions(answer: SearchSuggestions, onlyCity?: string): SearchOption[] {
  const only = onlyCity?.toLowerCase();
  // An API from before places were added answers without them.
  const places = (answer.places ?? []).filter(
    (place) =>
      (place.type === "CITY" || place.localitySlug) &&
      (!only || place.citySlug === only || place.city.toLowerCase() === only),
  );
  // The API's texts include bare place names, which the places already offer.
  const seen = new Set(places.map((place) => place.name.toLowerCase()));
  const homes: SearchOption[] = [];
  for (const { text, city } of answer.suggestions) {
    const key = text.trim().toLowerCase();
    if (!key || seen.has(key) || homes.length === MAX_HOMES) continue;
    if (only && city && city.toLowerCase() !== only) continue;
    seen.add(key);
    homes.push({ kind: "home", text: text.trim(), city });
  }
  return [
    ...places
      .filter((place) => place.type === "LOCALITY")
      .map((place): SearchOption => ({ kind: "locality", place })),
    ...places
      .filter((place) => place.type === "CITY")
      .map((place): SearchOption => ({ kind: "city", place })),
    ...homes,
  ];
}

/** Whether an option for an earlier text still has the new one in its name. */
export function stillMatches(option: SearchOption, typed: string): boolean {
  if ("place" in option) return splitMatch(option.place.name, typed) !== null;
  return option.kind === "home" && splitMatch(option.text, typed) !== null;
}

/** The search an option leads to, starting from the current one. Always its first page. */
export function searchForOption(
  option: Exclude<SearchOption, { kind: "clear-recent" }>,
  current: SearchCriteria,
): SearchCriteria {
  if (option.kind === "recent") {
    return criteriaFromSearchParams(new URLSearchParams(option.recent.href.split("?")[1]));
  }
  // Every option names its own place, so a locality, map area or point chosen before would hide it.
  const next: SearchCriteria = {
    ...current,
    localitySlugs: undefined,
    lat: undefined,
    lon: undefined,
    radiusKm: undefined,
    polygon: undefined,
    // Nothing to measure a distance from any more.
    sort: current.sort === "DISTANCE" ? undefined : current.sort,
    page: undefined,
  };
  if (option.kind === "home") {
    const elsewhere =
      option.city && current.city && option.city.toLowerCase() !== current.city.toLowerCase();
    return { ...next, city: elsewhere ? option.city! : current.city, q: option.text };
  }
  const { place } = option;
  return {
    ...next,
    city: place.city,
    q: undefined,
    localitySlugs: option.kind === "locality" ? [place.localitySlug!] : undefined,
  };
}

/** "12 homes", or null when there are none or the count is not known. */
export function homesLabel(listings: number | null): string | null {
  if (!listings || listings < 0) return null;
  return `${formatNumber(listings)} ${listings === 1 ? "home" : "homes"}`;
}

/** Splits a name around the first place it has the typed text; null when it hasn't. */
export function splitMatch(name: string, typed: string): [string, string, string] | null {
  const wanted = tidy(typed).toLowerCase();
  const lower = name.toLowerCase();
  // A few letters change length in lower case, which would move the split.
  const at = wanted && lower.length === name.length ? lower.indexOf(wanted) : -1;
  if (at === -1) return null;
  const end = at + wanted.length;
  return [name.slice(0, at), name.slice(at, end), name.slice(end)];
}

function tidy(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/**
 * Asks for suggestions once typing pauses. Only the latest text is answered:
 * asking again, or cancelling, drops whatever was under way. A failed or
 * overdue request answers with nothing; an answered text is never asked for
 * twice. While the list is held, nothing about it changes: what came in
 * meanwhile is delivered on release.
 */
export function suggestionLoader(request: typeof searchApi.suggest = searchApi.suggest) {
  const answered = new Map<string, SearchOption[]>();
  let timers: ReturnType<typeof setTimeout>[] = [];
  let underWay: AbortController | undefined;
  let held = false;
  let waiting: (() => void) | undefined;

  function stop() {
    timers.forEach(clearTimeout);
    underWay?.abort();
  }

  function cancel() {
    stop();
    held = false;
    waiting = undefined;
  }

  function hold(on: boolean) {
    held = on;
    if (held) return;
    const change = waiting;
    waiting = undefined;
    change?.();
  }

  function deliver(change: () => void) {
    if (held) waiting = change;
    else change();
  }

  function load(
    text: string,
    { city, cityOnly }: { city?: string; cityOnly?: boolean },
    onAnswer: (options: SearchOption[]) => void,
    /** The answer is taking long: the last list should not pass for it. */
    onSlow: () => void,
  ) {
    cancel();
    const q = tidy(text);
    if (q.length < MIN_QUERY || q.length > MAX_QUERY) return onAnswer([]);
    const key = JSON.stringify([q.toLowerCase(), city, cityOnly]);
    const known = answered.get(key);
    if (known) return onAnswer(known);

    const { signal } = (underWay = new AbortController());
    const ask = async () => {
      let options: SearchOption[] = [];
      try {
        options = suggestionOptions(await request(q, city, signal), cityOnly ? city : undefined);
        answered.set(key, options);
      } catch {
        // Suggestions are a help: without them the search box works as before.
      }
      if (signal.aborted) return;
      stop();
      deliver(() => onAnswer(options));
    };
    const giveUp = () => {
      stop();
      deliver(() => onAnswer([]));
    };
    timers = [
      setTimeout(ask, DEBOUNCE_MS),
      setTimeout(() => deliver(onSlow), GRACE_MS),
      setTimeout(giveUp, TIMEOUT_MS),
    ];
  }

  return { load, cancel, hold };
}
