import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

/**
 * Open/close state for a popover (account menu, cart, sort, filter pills). It closes on a click outside
 * `containerRef`, on Escape (focus goes back to `buttonRef`, the button that opened it) and when the page
 * changes. `keepOpenOnQueryChange`: stay open when only the query string changes, for popovers whose own
 * controls change it (the store's filter pills, where several options are ticked one after another).
 */
export function usePopover({ keepOpenOnQueryChange = false } = {}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const closeKey = keepOpenOnQueryChange ? location.pathname : location.pathname + location.search;

  // A link inside took the user to another page.
  useEffect(() => {
    setOpen(false);
  }, [closeKey]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(e: PointerEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return { open, setOpen, containerRef, buttonRef };
}
