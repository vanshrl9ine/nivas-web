"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import { ToggleChip } from "@/components/toggle-chip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { localityApi } from "@/lib/api/endpoints";
import type {
  Amenity,
  FacetBucket,
  Furnishing,
  ListingType,
  LocalityResponse,
  PropertyType,
  SearchCriteria,
} from "@/lib/api/types";
import { AMENITIES, FURNISHINGS, PROPERTY_TYPES } from "@/lib/api/types";
import { humanise } from "@/lib/format";
import { canonicalCity, parseBound } from "@/lib/search-params";
import { track } from "@/lib/analytics";
import { filterAppliedEvents } from "@/lib/filter-events";

interface Props {
  criteria: SearchCriteria;
  facets: Record<string, FacetBucket[]>;
  onChange: (patch: Partial<SearchCriteria>) => void;
  onClear: () => void;
  /** Keeps ids unique when the panel is rendered twice (sidebar and sheet). */
  idPrefix?: string;
}

/** 0 is a studio (1RK); 4 means "4 or more", matching the backend's bucketing. */
const BEDROOM_OPTIONS = [0, 1, 2, 3, 4] as const;

export function SearchFilters({
  criteria,
  facets,
  onChange: applyChange,
  onClear,
  idPrefix = "filters",
}: Props) {
  // Every change made here is one filter_applied per filter it touches (F-36).
  const onChange = (patch: Partial<SearchCriteria>) => {
    applyChange(patch);
    for (const event of filterAppliedEvents(patch)) track("filter_applied", event);
  };
  const [cities, setCities] = useState<string[]>([]);
  const [localities, setLocalities] = useState<{ city: string; list: LocalityResponse[] }>({
    city: "",
    list: [],
  });

  useEffect(() => {
    localityApi
      .cities()
      .then(setCities)
      // A failed reference-data load should not break the filter panel; the
      // city select simply stays empty and every other filter still works.
      .catch(() => setCities([]));
  }, []);

  const city = canonicalCity(cities, criteria.city);

  useEffect(() => {
    if (!city) return;
    localityApi
      .byCity(city)
      .then((list) => setLocalities({ city, list }))
      .catch(() => setLocalities({ city, list: [] }));
  }, [city]);

  const cityLocalities = city && localities.city === city ? localities.list : [];

  /** Facet counts, so each option can show how many results it would leave. */
  const countFor = (facet: string, key: string): number | undefined =>
    facets[facet]?.find((bucket) => bucket.key === key)?.count;

  const toggle = <T,>(list: T[] | undefined, value: T): T[] | undefined => {
    const current = list ?? [];
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value];
    return next.length > 0 ? next : undefined;
  };

  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Filters</h2>
        <Button variant="ghost" size="sm" onClick={onClear} className="h-auto p-1 text-xs">
          <X className="size-3" />
          Clear
        </Button>
      </div>

      {/* Listing type */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">I want to</legend>
        <div className="flex gap-2">
          {(["RENT", "SALE"] as ListingType[]).map((type) => (
            <Button
              key={type}
              variant={criteria.listingType === type ? "default" : "outline"}
              size="sm"
              className="flex-1"
              aria-pressed={criteria.listingType === type}
              onClick={() =>
                onChange({ listingType: criteria.listingType === type ? undefined : type })
              }
            >
              {type === "RENT" ? "Rent" : "Buy"}
            </Button>
          ))}
        </div>
      </fieldset>

      {/* The most asked-for rental filter: no broker, no brokerage (F-19). */}
      <div className="flex items-start gap-2 rounded-md border p-2.5 text-sm">
        <Checkbox
          id={id("owner-only")}
          className="mt-0.5"
          aria-describedby={id("owner-only-hint")}
          checked={criteria.sellerType === "OWNER"}
          onCheckedChange={(value) =>
            onChange({ sellerType: value === true ? "OWNER" : undefined })
          }
        />
        <div>
          <Label htmlFor={id("owner-only")} className="cursor-pointer font-medium">
            Owner only (no brokerage)
          </Label>
          <p id={id("owner-only-hint")} className="text-xs text-muted-foreground">
            Homes listed by their owners, not agents.
          </p>
        </div>
      </div>

      <Separator />

      {/* City, then its localities */}
      <div className="space-y-2">
        <Label htmlFor={id("city")} className="text-xs font-medium text-muted-foreground">
          City
        </Label>
        <Select
          value={city ?? "__any"}
          // Localities belong to a city, so a new city starts with none.
          onValueChange={(value) =>
            onChange({ city: value === "__any" ? undefined : value, localitySlugs: undefined })
          }
        >
          <SelectTrigger id={id("city")} className="w-full">
            <SelectValue placeholder="Any city" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__any">Any city</SelectItem>
            {/* The city from the URL is always an option, even if the reference
                data failed to load — a Select whose value matches no item
                renders blank, silently hiding an active filter. */}
            {Array.from(new Set([...cities, city].filter(Boolean) as string[])).map((option) => (
              <SelectItem key={option} value={option}>
                {humanise(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">Localities</legend>
        {!city ? (
          <p className="text-xs text-muted-foreground">Pick a city to choose localities.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {/* Selected slugs stay listed even before the city's list loads. */}
            {mergeLocalities(cityLocalities, criteria.localitySlugs).map((locality) => {
              const selected = criteria.localitySlugs?.includes(locality.slug) ?? false;
              const count = countFor("localityName", locality.name);
              return (
                <ToggleChip
                  key={locality.slug}
                  pressed={selected}
                  onPressedChange={() =>
                    onChange({ localitySlugs: toggle(criteria.localitySlugs, locality.slug) })
                  }
                >
                  {locality.name}
                  {count !== undefined && <span className="opacity-70">{count}</span>}
                </ToggleChip>
              );
            })}
          </div>
        )}
      </fieldset>

      <Separator />

      <RangeFilter
        id={id("budget")}
        label="Budget (₹)"
        min={criteria.minPrice}
        max={criteria.maxPrice}
        onApply={(minPrice, maxPrice) => onChange({ minPrice, maxPrice })}
      />

      <Separator />

      {/* Bedrooms */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">Bedrooms</legend>
        <div className="flex flex-wrap gap-2">
          {BEDROOM_OPTIONS.map((count) => {
            const selected = criteria.bedrooms?.includes(count) ?? false;
            const facetCount = countFor("bedrooms", String(count));
            return (
              <Button
                key={count}
                variant={selected ? "default" : "outline"}
                size="sm"
                aria-pressed={selected}
                onClick={() => onChange({ bedrooms: toggle(criteria.bedrooms, count) })}
              >
                {count === 0 ? "Studio" : `${count}${count === 4 ? "+" : ""} BHK`}
                {facetCount !== undefined && (
                  <span className="ml-1 text-xs opacity-70">{facetCount}</span>
                )}
              </Button>
            );
          })}
        </div>
      </fieldset>

      <Separator />

      {/* Property type */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">Property type</legend>
        <div className="space-y-1.5">
          {PROPERTY_TYPES.map((type) => {
            const count = countFor("propertyType", type);
            const selected = criteria.propertyTypes?.includes(type) ?? false;
            // Hide types with no matches, unless already selected — otherwise
            // unticking your own filter becomes impossible.
            if (count === undefined && !selected) return null;

            return (
              <CheckRow
                key={type}
                id={id(`type-${type}`)}
                checked={selected}
                label={humanise(type)}
                count={count}
                onToggle={() =>
                  onChange({ propertyTypes: toggle(criteria.propertyTypes, type as PropertyType) })
                }
              />
            );
          })}
        </div>
      </fieldset>

      <Separator />

      {/* Furnishing */}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">Furnishing</legend>
        <div className="space-y-1.5">
          {FURNISHINGS.map((option) => {
            const count = countFor("furnishing", option);
            const selected = criteria.furnishing?.includes(option) ?? false;
            if (count === undefined && !selected) return null;
            return (
              <CheckRow
                key={option}
                id={id(`furnishing-${option}`)}
                checked={selected}
                label={humanise(option)}
                count={count}
                onToggle={() =>
                  onChange({ furnishing: toggle(criteria.furnishing, option as Furnishing) })
                }
              />
            );
          })}
        </div>
      </fieldset>

      <Separator />

      <RangeFilter
        id={id("area")}
        label="Area (sq.ft)"
        min={criteria.minAreaSqft}
        max={criteria.maxAreaSqft}
        onApply={(minAreaSqft, maxAreaSqft) => onChange({ minAreaSqft, maxAreaSqft })}
      />

      <Separator />

      {/* Amenities — the backend requires ALL of these, not any */}
      <fieldset className="space-y-2">
        <div className="flex items-center justify-between">
          <legend className="text-xs font-medium text-muted-foreground">Amenities</legend>
          <span className="text-[10px] text-muted-foreground">all must match</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {AMENITIES.map((amenity) => {
            const selected = criteria.amenities?.includes(amenity) ?? false;
            const count = countFor("amenities", amenity);
            if (count === undefined && !selected) return null;

            return (
              <ToggleChip
                key={amenity}
                pressed={selected}
                onPressedChange={() =>
                  onChange({ amenities: toggle(criteria.amenities, amenity as Amenity) })
                }
              >
                {humanise(amenity)}
                {count !== undefined && <span className="opacity-70">{count}</span>}
              </ToggleChip>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

function CheckRow({
  id,
  checked,
  label,
  count,
  onToggle,
}: {
  id: string;
  checked: boolean;
  label: string;
  count: number | undefined;
  onToggle: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm" htmlFor={id}>
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onToggle(value === true)} />
      <span className="flex-1">{label}</span>
      {count !== undefined && <span className="text-xs text-muted-foreground">{count}</span>}
    </label>
  );
}

/** A selected slug whose locality has not loaded yet still gets a chip. */
function mergeLocalities(
  list: LocalityResponse[],
  selected: string[] | undefined,
): Pick<LocalityResponse, "slug" | "name">[] {
  const known = new Set(list.map((locality) => locality.slug));
  const missing = (selected ?? [])
    .filter((slug) => !known.has(slug))
    .map((slug) => ({ slug, name: humanise(slug.replace(/-/g, "_")) }));
  return [...list, ...missing];
}

/** How long typing must pause before a bound is applied. */
const APPLY_AFTER_MS = 600;

/**
 * A min/max pair that searches once typing stops (or on Enter, or on leaving
 * the field), not on every keystroke: each change is a navigation, so typing
 * "45000" used to leave five history entries and fire five searches.
 */
function RangeFilter({
  id,
  label,
  min,
  max,
  onApply,
}: {
  id: string;
  label: string;
  min: number | undefined;
  max: number | undefined;
  onApply: (min: number | undefined, max: number | undefined) => void;
}) {
  const [draft, setDraft] = useState<{ min: string; max: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shown = draft ?? { min: min?.toString() ?? "", max: max?.toString() ?? "" };

  // A pending apply must not fire after the panel has gone (the mobile sheet).
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function apply(next: { min: string; max: string }) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setDraft(null);
    const nextMin = parseBound(next.min);
    const nextMax = parseBound(next.max);
    if (nextMin !== min || nextMax !== max) onApply(nextMin, nextMax);
  }

  function edit(key: "min" | "max", value: string) {
    const next = { ...shown, [key]: value };
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(next), APPLY_AFTER_MS);
  }

  const field = (key: "min" | "max") => (
    <Input
      id={`${id}-${key}`}
      inputMode="numeric"
      aria-label={`${label}, ${key === "min" ? "minimum" : "maximum"}`}
      placeholder={key === "min" ? "Min" : "Max"}
      value={shown[key]}
      onChange={(event) => edit(key, event.target.value)}
      onBlur={() => draft && apply(draft)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && draft) apply(draft);
      }}
    />
  );

  return (
    <div className="space-y-2">
      <Label htmlFor={`${id}-min`} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      <div className="flex items-center gap-2">
        {field("min")}
        <span className="text-muted-foreground" aria-hidden>
          –
        </span>
        {field("max")}
      </div>
    </div>
  );
}
