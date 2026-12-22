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

/** The answer as options in the order they are shown: localities, cities, matching homes. */
export function suggestionOptions(answer: SearchSuggestions): SearchOption[] {
  // An API from before places were added answers without them.
  const places = answer.places ?? [];
  const seen = new Set<string>();
  const homes: SearchOption[] = [];
  for (const { text, city } of answer.suggestions) {
    const key = text.trim().toLowerCase();
    if (!key || seen.has(key) || homes.length === MAX_HOMES) continue;
    seen.add(key);
    homes.push({ kind: "home", text: text.trim(), city });
  }
  return [
    ...places
      .filter((place) => place.type === "LOCALITY" && place.localitySlug)
      .map((place): SearchOption => ({ kind: "locality", place })),
    ...places
      .filter((place) => place.type === "CITY")
      .map((place): SearchOption => ({ kind: "city", place })),
    ...homes,
  ];
}

const NO_AREA = { lat: undefined, lon: undefined, radiusKm: undefined, polygon: undefined };

/** The search an option leads to, starting from the current one. Always its first page. */
export function searchForOption(
  option: Exclude<SearchOption, { kind: "clear-recent" }>,
  current: SearchCriteria,
): SearchCriteria {
  if (option.kind === "recent") {
    return criteriaFromSearchParams(new URLSearchParams(option.recent.href.split("?")[1]));
  }
  const next = { ...current, localitySlugs: undefined, page: undefined };
  if (option.kind === "home") {
    // The text names its own place, so filters for another one would hide it.
    const elsewhere =
      option.city && current.city && option.city.toLowerCase() !== current.city.toLowerCase();
    return { ...next, ...(elsewhere ? inCity(current, option.city!) : {}), q: option.text };
  }
  const { place } = option;
  return {
    ...next,
    ...inCity(current, place.city),
    q: undefined,
    localitySlugs: option.kind === "locality" ? [place.localitySlug!] : undefined,
  };
}

/** A new city, without the map area or point that belonged to the old place. */
function inCity(current: SearchCriteria, city: string): Partial<SearchCriteria> {
  return {
    ...NO_AREA,
    city,
    // Nothing to measure a distance from any more.
    sort: current.sort === "DISTANCE" ? undefined : current.sort,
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
 * asking again, or cancelling, drops whatever was under way. A failed request
 * answers with nothing; an answered text is never asked for twice.
 */
export function suggestionLoader(request: typeof searchApi.suggest = searchApi.suggest) {
  const answered = new Map<string, SearchOption[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let underWay: AbortController | undefined;

  function cancel() {
    clearTimeout(timer);
    underWay?.abort();
  }

  function load(
    text: string,
    city: string | undefined,
    onAnswer: (options: SearchOption[]) => void,
  ) {
    cancel();
    const q = tidy(text);
    if (q.length < MIN_QUERY || q.length > MAX_QUERY) return onAnswer([]);
    const key = JSON.stringify([q.toLowerCase(), city]);
    const known = answered.get(key);
    if (known) return onAnswer(known);

    const { signal } = (underWay = new AbortController());
    timer = setTimeout(async () => {
      let options: SearchOption[] = [];
      try {
        options = suggestionOptions(await request(q, city, signal));
        answered.set(key, options);
      } catch {
        // Suggestions are a help: without them the search box works as before.
      }
      if (!signal.aborted) onAnswer(options);
    }, DEBOUNCE_MS);
  }

  return { load, cancel };
}
