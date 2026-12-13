import { useSyncExternalStore } from "react";

/**
 * Whether a CSS media query matches right now, e.g. useMediaQuery("(max-width: 639px)"); re-renders when
 * that changes (window resized, phone rotated). For choosing between two different components; plain
 * responsive styling stays in Tailwind classes (sm:, lg:).
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}
