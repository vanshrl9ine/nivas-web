"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { PinPicker } from "@/components/map/pin-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { localityApi, placesApi } from "@/lib/api/endpoints";
import type { LocalityResponse, LocalitySuggestion } from "@/lib/api/types";
import { cn } from "@/lib/utils";

import {
  type CityOption,
  cityOptions,
  cityOptionsFromNames,
  filterLocalities,
  findCity,
  localityForSuggestion,
  mapTilesConfigured,
  pincodeProblem,
} from "./location";

/** The form fields this section edits. */
export interface LocationValue {
  city: string;
  localityId?: string | null;
  addressLine?: string | null;
  state: string;
  pincode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

/** What set the coordinates last: the locality's centre, the pin, or typing them. */
export type CoordinateSource = "centroid" | "pin" | "manual";

/**
 * The cities a listing can be in: the places registry (with pincode
 * prefixes), or the older city names if that is not answering.
 */
export function useCityOptions(): CityOption[] {
  const [cities, setCities] = useState<CityOption[]>([]);
  useEffect(() => {
    let active = true;
    placesApi
      .cities()
      .then(cityOptions)
      .catch(() => localityApi.cities().then(cityOptionsFromNames))
      .catch(() => [])
      .then((loaded) => {
        if (active) setCities(loaded);
      });
    return () => {
      active = false;
    };
  }, []);
  return cities;
}

/**
 * "Where it is" (F-14): city, locality search, address, pincode checked
 * against the city, and coordinates that default to the locality's centre.
 * A map pin only with a tile server configured; raw coordinates under
 * "Advanced".
 */
export function LocationFields({
  value,
  cities,
  errors,
  onChange,
  onCoordinates,
  onFieldError,
  disabled = false,
}: {
  value: LocationValue;
  cities: readonly CityOption[];
  errors: Record<string, string>;
  onChange: (patch: Partial<LocationValue>) => void;
  /** Called with what set the coordinates, whenever they change. */
  onCoordinates: (source: CoordinateSource) => void;
  onFieldError: (field: string, message: string | null) => void;
  /**
   * A closed listing (PM-SELLER-11, RC-WEB-CORRECTNESS-2): a disabled fieldset
   * doesn't stop a Radix Select opening, so the city Select is told directly.
   */
  disabled?: boolean;
}) {
  const city = findCity(cities, value.city);
  const [localities, setLocalities] = useState<LocalityResponse[]>([]);
  // Set when the seller picks another city, so the State can follow it once
  // that city's localities have loaded (cities without a registry State).
  const cityChangedRef = useRef(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const showAdvanced = advancedOpen || Boolean(errors.latitude || errors.longitude);

  // Reload localities whenever the city changes; the city and locality must
  // agree or the listing ends up filed under a locality in a different city.
  useEffect(() => {
    if (!value.city) return;
    let active = true;
    localityApi
      .byCity(value.city)
      .then((loaded) => {
        if (!active) return;
        setLocalities(loaded);
        if (cityChangedRef.current && loaded.length > 0) {
          cityChangedRef.current = false;
          if (!findCity(cities, value.city)?.state) onChange({ state: loaded[0].state });
        }
      })
      .catch(() => active && setLocalities([]));
    return () => {
      active = false;
    };
    // onChange and cities are read for the city change that started this load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.city]);

  /**
   * A locality, its coordinates and the State belong to one city: they are
   * cleared on a city change, and the State follows the new city.
   */
  function selectCity(name: string) {
    if (name === value.city) return;
    cityChangedRef.current = true;
    const next = findCity(cities, name);
    onChange({
      city: name,
      localityId: null,
      latitude: null,
      longitude: null,
      ...(next?.state ? { state: next.state } : {}),
    });
    if (value.pincode) onFieldError("pincode", pincodeProblem(value.pincode, next));
  }

  /** Copies the locality's centre, so publishing has coordinates without typing any. */
  function selectLocality(locality: LocalityResponse) {
    onChange({
      localityId: locality.id,
      latitude: locality.latitude ?? value.latitude ?? null,
      longitude: locality.longitude ?? value.longitude ?? null,
      state: locality.state || value.state,
    });
    onCoordinates("centroid");
  }

  const selected = localities.find((locality) => locality.id === value.localityId);
  const hasPoint = value.latitude != null && value.longitude != null;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="city">City</Label>
        <Select disabled={disabled} value={value.city} onValueChange={selectCity}>
          <SelectTrigger id="city" className="w-full" data-field="city">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(cities.length > 0 ? cities.map((option) => option.name) : [value.city]).map(
              (name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <LocalitySearch
          key={value.city}
          citySlug={city?.slug ?? value.city}
          localities={localities}
          selected={selected}
          error={errors.localityId}
          onSelect={selectLocality}
        />
        <p className="text-xs text-muted-foreground">
          {selected
            ? `The listing is placed at the centre of ${selected.name}. Fine-tune it below if you like.`
            : "Publishing needs a locality: it places the listing on the map and in search."}
        </p>
      </div>

      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="address">Address</Label>
        <Input
          id="address"
          {...fieldProps("addressLine", errors)}
          maxLength={255}
          value={value.addressLine ?? ""}
          onChange={(event) => onChange({ addressLine: event.target.value })}
        />
        <Message field="addressLine" errors={errors} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="state">State</Label>
        <Input
          id="state"
          {...fieldProps("state", errors)}
          required
          value={value.state}
          onChange={(event) => onChange({ state: event.target.value })}
        />
        <Message field="state" errors={errors} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="pincode">Pincode</Label>
        <Input
          id="pincode"
          {...fieldProps("pincode", errors)}
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          value={value.pincode ?? ""}
          onChange={(event) => onChange({ pincode: event.target.value })}
          onBlur={(event) => onFieldError("pincode", pincodeProblem(event.target.value, city))}
        />
        <Message field="pincode" errors={errors} />
      </div>

      {mapTilesConfigured() && (
        <div className="space-y-2 sm:col-span-2">
          <p className="text-sm font-medium">Pin on the map</p>
          <p className="text-xs text-muted-foreground">
            Drag the pin, or use the arrow keys, to the building&apos;s entrance.
          </p>
          <PinPicker
            value={hasPoint ? { latitude: value.latitude!, longitude: value.longitude! } : null}
            onChange={(point) => {
              onChange(point);
              onCoordinates("pin");
            }}
          />
        </div>
      )}

      <div className="sm:col-span-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2"
          aria-expanded={showAdvanced}
          aria-controls="location-advanced"
          onClick={() => setAdvancedOpen(!showAdvanced)}
        >
          {showAdvanced ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          Advanced: exact coordinates
        </Button>
        {showAdvanced && (
          <div id="location-advanced" className="mt-2 grid gap-4 sm:grid-cols-2">
            <CoordinateField
              label="Latitude"
              field="latitude"
              value={value.latitude ?? null}
              errors={errors}
              onChange={(latitude) => {
                onChange({ latitude });
                onCoordinates("manual");
              }}
            />
            <CoordinateField
              label="Longitude"
              field="longitude"
              value={value.longitude ?? null}
              errors={errors}
              onChange={(longitude) => {
                onChange({ longitude });
                onCoordinates("manual");
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Type-ahead over `/localities/suggest` for the chosen city, falling back to
 * the city's loaded list. Only localities the form can file the listing under
 * (it needs their id) are offered.
 */
function LocalitySearch({
  citySlug,
  localities,
  selected,
  error,
  onSelect,
}: {
  citySlug: string;
  localities: readonly LocalityResponse[];
  selected: LocalityResponse | undefined;
  error?: string;
  onSelect: (locality: LocalityResponse) => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState<string | null>(null); // null: not typing
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [fetched, setFetched] = useState<{ query: string; items: LocalitySuggestion[] } | null>(
    null,
  );

  useEffect(() => {
    if (query === null || !query.trim()) return;
    let current = true;
    const timer = window.setTimeout(() => {
      localityApi
        .suggest(query.trim(), citySlug)
        .catch(() => null)
        .then((items) => {
          if (current) setFetched({ query, items: items ?? filterLocalities(localities, query) });
        });
    }, 200);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [query, citySlug, localities]);

  const typed = query ?? "";
  const suggestions =
    query && fetched?.query === query
      ? fetched.items
      : filterLocalities(localities, typed, typed.trim() ? 10 : localities.length);
  const options = suggestions
    .map((suggestion) => localityForSuggestion(localities, suggestion))
    .filter((locality): locality is LocalityResponse => locality !== undefined);
  const showList = open && options.length > 0;
  const activeIndex = Math.min(active, options.length - 1);

  function choose(locality: LocalityResponse) {
    onSelect(locality);
    setQuery(null);
    setOpen(false);
  }

  return (
    <div className="relative space-y-2">
      <Label htmlFor="locality">Locality</Label>
      <Input
        id="locality"
        role="combobox"
        autoComplete="off"
        placeholder={localities.length > 0 ? "Start typing, e.g. Koramangala" : "Loading…"}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList ? `${listId}-${activeIndex}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "localityId-error" : undefined}
        data-field="localityId"
        value={query ?? selected?.name ?? ""}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setQuery(null);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((index) => Math.min(index + 1, options.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && showList) {
            event.preventDefault();
            choose(options[activeIndex]);
          } else if (event.key === "Escape") {
            setOpen(false);
            setQuery(null);
          }
        }}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Localities"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md"
        >
          {options.map((locality, index) => (
            <li
              key={locality.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className={cn(
                "cursor-pointer rounded-sm px-2 py-1.5",
                index === activeIndex && "bg-accent text-accent-foreground",
              )}
              // Keeps focus in the input, so blur does not close the list first.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(locality)}
            >
              {locality.name}
            </li>
          ))}
        </ul>
      )}
      <Message field="localityId" errors={error ? { localityId: error } : {}} />
    </div>
  );
}

function CoordinateField({
  label,
  field,
  value,
  errors,
  onChange,
}: {
  label: string;
  field: "latitude" | "longitude";
  value: number | null;
  errors: Record<string, string>;
  onChange: (value: number | null) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={field}>{label}</Label>
      <Input
        id={field}
        type="number"
        step="any"
        {...fieldProps(field, errors)}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
      />
      <Message field={field} errors={errors} />
    </div>
  );
}

function fieldProps(field: string, errors: Record<string, string>) {
  return errors[field]
    ? { "aria-invalid": true, "aria-describedby": `${field}-error`, "data-field": field }
    : { "data-field": field };
}

function Message({ field, errors }: { field: string; errors: Record<string, string> }) {
  const message = errors[field];
  if (!message) return null;
  return (
    <p id={`${field}-error`} className="text-xs text-destructive">
      {message}
    </p>
  );
}
