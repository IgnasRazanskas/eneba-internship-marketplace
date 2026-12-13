import { useEffect, useState } from "react";

/**
 * Returns `value`, but only after it has stopped changing for `delayMs`.
 * Used so the search box asks the API once the user pauses typing, not on every keystroke.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    // A new value before the delay is up cancels the pending update.
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
