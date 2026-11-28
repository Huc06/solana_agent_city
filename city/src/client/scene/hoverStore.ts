import { useSyncExternalStore } from "react";
import type { CityProperty } from "../../shared/types";

// The building or kiosk under the pointer. The 3D scene writes it, and the HUD reads it to say what
// the user is pointing at, without passing callbacks through every scene component.
let hovered: CityProperty | null = null;
const listeners = new Set<() => void>();

export function setHoveredProperty(property: CityProperty | null): void {
  if (hovered === property) return;
  hovered = property;
  for (const l of listeners) l();
}

export function useHoveredProperty(): CityProperty | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => hovered,
    () => null,
  );
}
