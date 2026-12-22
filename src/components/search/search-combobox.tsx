"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Building2, History, type LucideIcon, MapPin, Search, X } from "lucide-react";

import { Input } from "@/components/ui/input";
import type { SearchCriteria } from "@/lib/api/types";
import { clearRecentSearches, readRecentSearches } from "@/lib/recent-searches";
import {
  homesLabel,
  searchForOption,
  type SearchOption,
  splitMatch,
  stillMatches,
  suggestionLoader,
} from "@/lib/search-suggestions";
import { cn } from "@/lib/utils";

const GROUPS: Record<SearchOption["kind"], { heading: string | null; icon: LucideIcon }> = {
  locality: { heading: "Localities", icon: MapPin },
  city: { heading: "Cities", icon: Building2 },
  home: { heading: "Matching homes", icon: Search },
  recent: { heading: "Recent searches", icon: History },
  "clear-recent": { heading: null, icon: X },
};

/** Room for a few rows; with less than this under the box, the page scrolls it up. */
const MIN_LIST_HEIGHT = 200;
/** The sticky header (4rem) and a little space. */
const HEADER_HEIGHT = 72;

/**
 * The search text box with its suggestions: places and matching homes while
 * typing, recent searches while empty. Enter with nothing highlighted submits
 * the form around it, as in a plain text box. The list spans the nearest
 * positioned ancestor, so make that form `relative`.
 */
export function SearchCombobox({
  value,
  onValueChange,
  criteria,
  onSearch,
  city,
  cityOnly,
  placeholder = "Try: 2 bhk koramangala with parking",
  className,
  children,
}: {
  value: string;
  onValueChange: (value: string) => void;
  /** The search an option refines; its other filters are kept. */
  criteria: SearchCriteria;
  /** Called with the whole search an option leads to. */
  onSearch: (next: SearchCriteria) => void;
  /** Suggest this city's places first; with `cityOnly`, no others. */
  city?: string;
  cityOnly?: boolean;
  placeholder?: string;
  className?: string;
  /** Drawn inside the box, such as an icon. */
  children?: React.ReactNode;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [loader] = useState(() => suggestionLoader());
  const [options, setOptions] = useState<SearchOption[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // -1: nothing highlighted
  const [cleared, setCleared] = useState(false);

  const showList = open && options.length > 0;
  const optionId = (index: number) => `${id}-option-${index}`;

  useEffect(() => loader.cancel, [loader]);

  // Text typed before the page's scripts ran is in the box only: React heard no change.
  useEffect(() => {
    const typed = inputRef.current!.value;
    if (typed !== value) onValueChange(typed);
    // Once, as the box comes alive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keeps the end of the list above the on-screen keyboard.
  useEffect(() => {
    const list = listRef.current;
    if (!showList || !list) return;
    const viewport = window.visualViewport;
    const room = () =>
      (viewport ? viewport.offsetTop + viewport.height : window.innerHeight) -
      list.getBoundingClientRect().top -
      8;
    const fit = () => {
      list.style.maxHeight = `min(24rem, ${Math.max(room(), MIN_LIST_HEIGHT)}px)`;
    };
    const makeRoom = () => {
      const missing = MIN_LIST_HEIGHT - room();
      const above = inputRef.current!.getBoundingClientRect().top - HEADER_HEIGHT;
      if (missing > 0 && above > 0) window.scrollBy({ top: Math.min(missing, above) });
      fit();
    };
    makeRoom();
    viewport?.addEventListener("resize", makeRoom);
    viewport?.addEventListener("scroll", fit);
    window.addEventListener("scroll", fit, { passive: true });
    return () => {
      viewport?.removeEventListener("resize", makeRoom);
      viewport?.removeEventListener("scroll", fit);
      window.removeEventListener("scroll", fit);
    };
  }, [showList]);

  function close() {
    loader.cancel();
    setOpen(false);
    setActive(-1);
  }

  /** Recent searches for an empty box (read now: another tab may have changed them), else suggestions. */
  function show(text: string) {
    setOpen(true);
    setActive(-1);
    setCleared(false);
    if (text) {
      loader.load(text, { city, cityOnly }, setOptions, () =>
        setOptions((last) => last.filter((option) => stillMatches(option, text))),
      );
      return;
    }
    loader.cancel();
    const recent = readRecentSearches().map(
      (search): SearchOption => ({ kind: "recent", recent: search }),
    );
    setOptions(recent.length > 0 ? [...recent, { kind: "clear-recent" }] : []);
  }

  function choose(option: SearchOption) {
    close();
    if (option.kind === "clear-recent") {
      clearRecentSearches();
      setCleared(true);
      return;
    }
    onSearch(searchForOption(option, criteria));
  }

  /** Highlights a row, or none (-1). The rows stay as they are for as long as one is highlighted. */
  function highlight(index: number) {
    setActive(index);
    loader.hold(index >= 0);
  }

  function moveTo(index: number) {
    highlight(index);
    document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    // Enter and the arrows belong to the input method while it is composing (229: Safari).
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (!showList) return show(value);
      // One stop past either end is the text box itself, with nothing highlighted.
      const stops = options.length + 1;
      const step = event.key === "ArrowDown" ? 1 : -1;
      moveTo(((active + 1 + step + stops) % stops) - 1);
    } else if (event.key === "Enter") {
      if (showList && active >= 0) {
        event.preventDefault();
        choose(options[active]);
      } else close();
    } else if (event.key === "Escape") {
      // A search field would clear its text.
      event.preventDefault();
      close();
    } else if (event.key === "Tab") close();
  }

  const showRecent = () => {
    if (!value && !showList) show("");
  };
  const found = options.filter((option) => option.kind !== "clear-recent").length;
  const noun = options[0]?.kind === "recent" ? "recent search" : "suggestion";

  return (
    <div className="min-w-0 flex-1">
      <div className="relative">
        {children}
        <Input
          ref={inputRef}
          type="search"
          name="q"
          role="combobox"
          aria-label="Search listings"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          placeholder={placeholder}
          // 16 px on any touch screen: iOS zooms in on a smaller one, in landscape too.
          className={cn("h-11 pointer-coarse:text-base", className)}
          value={value}
          onChange={(event) => {
            const text = event.target.value;
            // Recent searches don't answer what is being typed; the last suggestions stay until the next.
            if (!value) setOptions([]);
            onValueChange(text);
            show(text);
          }}
          onFocus={showRecent}
          onClick={showRecent}
          onBlur={close}
          onKeyDown={onKeyDown}
        />
      </div>
      {showList && (
        <div
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label="Search suggestions"
          className="absolute inset-x-0 top-full z-40 mt-1 max-h-96 overflow-y-auto overscroll-contain rounded-lg border bg-popover p-1 text-left text-sm text-popover-foreground shadow-md sm:max-w-xl"
          // Keeps focus in the text box, so its blur does not close the list first.
          onMouseDown={(event) => event.preventDefault()}
          onMouseLeave={() => highlight(-1)}
          // A finger that scrolls the list instead of choosing from it.
          onPointerCancel={() => highlight(-1)}
        >
          {groupsOf(options).map(({ kind, items }) => {
            const { heading, icon: Icon } = GROUPS[kind];
            const headingId = `${id}-${kind}`;
            const rows = items.map(({ option, index }) => (
              <div
                key={index}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5",
                  index === active && "bg-accent text-accent-foreground [&_span]:text-accent-foreground",
                )}
                // Not a list opening under a pointer at rest: Enter would then choose that row.
                onMouseMove={(event) => {
                  if (event.movementX || event.movementY) highlight(index);
                }}
                // A finger gives no earlier sign: the row under it must still be there when it lifts.
                onPointerDown={() => highlight(index)}
                onClick={(event) => {
                  // Puts the on-screen keyboard away, so the results are in view.
                  if ((event.nativeEvent as PointerEvent).pointerType === "touch") {
                    inputRef.current?.blur();
                  }
                  choose(option);
                }}
              >
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <OptionText option={option} typed={value} />
              </div>
            ));
            return heading ? (
              <div key={kind} role="group" aria-labelledby={headingId}>
                <div
                  id={headingId}
                  role="presentation"
                  className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
                >
                  {heading}
                </div>
                {rows}
              </div>
            ) : (
              <Fragment key={kind}>{rows}</Fragment>
            );
          })}
        </div>
      )}
      <p aria-live="polite" className="sr-only">
        {showList
          ? `${found} ${noun}${found === 1 ? "" : noun.endsWith("h") ? "es" : "s"} available`
          : cleared && "Recent searches cleared"}
      </p>
    </div>
  );
}

function OptionText({ option, typed }: { option: SearchOption; typed: string }) {
  switch (option.kind) {
    case "locality":
    case "city": {
      const { name, city, listings } = option.place;
      const homes = homesLabel(listings);
      return (
        <>
          <span className="min-w-0 flex-1 wrap-break-word">
            <Matched text={name} typed={typed} />
            {option.kind === "locality" && <span className="text-muted-foreground">, {city}</span>}
          </span>{" "}
          {homes && <span className="shrink-0 text-xs text-muted-foreground">{homes}</span>}
        </>
      );
    }
    case "home":
      return (
        <span className="min-w-0 wrap-break-word">
          <Matched text={option.text} typed={typed} />
        </span>
      );
    case "recent":
      return <span className="min-w-0 wrap-break-word">{option.recent.label}</span>;
    case "clear-recent":
      return <span className="text-muted-foreground">Clear recent searches</span>;
  }
}

function Matched({ text, typed }: { text: string; typed: string }) {
  const parts = splitMatch(text, typed);
  if (!parts) return text;
  return (
    <>
      {parts[0]}
      <span className="font-semibold">{parts[1]}</span>
      {parts[2]}
    </>
  );
}

/** The options in their groups, each with its place in the whole list. */
function groupsOf(options: SearchOption[]) {
  const groups: { kind: SearchOption["kind"]; items: { option: SearchOption; index: number }[] }[] =
    [];
  options.forEach((option, index) => {
    if (groups.at(-1)?.kind !== option.kind) groups.push({ kind: option.kind, items: [] });
    groups.at(-1)!.items.push({ option, index });
  });
  return groups;
}
