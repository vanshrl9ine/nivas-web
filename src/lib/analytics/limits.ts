/**
 * GA4's collection limits, applied in one place.
 *
 * GA does not reject an oversized hit; it truncates or drops parts of it
 * without saying so. Enforcing the limits here means what we send is what
 * arrives, and the debug log shows exactly that.
 */

import { isPersonalKey, looksPersonal } from "./pii";

export const MAX_EVENT_NAME_LENGTH = 40;
export const MAX_PARAMS_PER_EVENT = 25;
export const MAX_PARAM_NAME_LENGTH = 40;
export const MAX_PARAM_VALUE_LENGTH = 100;
export const MAX_ITEMS = 200;

const SNAKE_CASE = /^[a-z][a-z0-9_]*$/;

/** GA4 reserves these prefixes for its own params and events. */
const RESERVED_PREFIXES = ["ga_", "google_", "firebase_"];

export function isValidName(name: string, maxLength: number): boolean {
  return (
    name.length <= maxLength &&
    SNAKE_CASE.test(name) &&
    !RESERVED_PREFIXES.some((prefix) => name.startsWith(prefix))
  );
}

export type ParamValue = string | number | boolean;
export type Params = Record<string, ParamValue | Record<string, ParamValue>[]>;

function clampValue(value: unknown): ParamValue | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, MAX_PARAM_VALUE_LENGTH) : undefined;
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "boolean") return value;
  return undefined;
}

/** A key GA would reject, or one that would carry personal data. */
function refused(key: string, raw: unknown): boolean {
  return !isValidName(key, MAX_PARAM_NAME_LENGTH) || isPersonalKey(key) || looksPersonal(key, raw);
}

function cleanObject(input: Record<string, unknown>): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  for (const [key, raw] of Object.entries(input)) {
    if (refused(key, raw)) continue;
    const value = clampValue(raw);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Drops empty values, badly named keys and anything that looks like personal
 * data (see pii.ts), clamps strings, keeps `items`
 * arrays (GA4 ecommerce) within bounds, and keeps at most 25 params.
 *
 * Returns the dropped keys too, so a debug build can say what went missing.
 */
export function sanitizeParams(input: Record<string, unknown>): {
  params: Params;
  dropped: string[];
} {
  const params: Params = {};
  const dropped: string[] = [];

  for (const [key, raw] of Object.entries(input)) {
    if (key === "items" && Array.isArray(raw)) {
      params.items = raw
        .slice(0, MAX_ITEMS)
        .filter(
          (item): item is Record<string, unknown> => typeof item === "object" && item !== null,
        )
        .map(cleanObject);
      continue;
    }
    if (refused(key, raw)) {
      dropped.push(key);
      continue;
    }
    const value = clampValue(raw);
    if (value !== undefined) params[key] = value;
  }

  const keys = Object.keys(params);
  for (const extra of keys.slice(MAX_PARAMS_PER_EVENT)) {
    dropped.push(extra);
    delete params[extra];
  }
  return { params, dropped };
}
