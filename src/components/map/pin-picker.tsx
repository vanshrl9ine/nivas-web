"use client";

/**
 * Optional map pin for a listing's location (F-14): draggable, nudged with the
 * arrow keys. Renders nothing, and requests nothing, without
 * NEXT_PUBLIC_MAP_TILES_URL.
 *
 * Contract (backlog §1.4), mounted by fe2 in the listing form (FE2-17). Stub
 * (FE1-00): renders nothing until FE1-20.
 */
export interface PinValue {
  latitude: number;
  longitude: number;
}

export interface PinPickerProps {
  /** Null: no pin placed yet. */
  value: PinValue | null;
  onChange: (value: PinValue) => void;
}

export function PinPicker(props: PinPickerProps) {
  void props;
  return null;
}
