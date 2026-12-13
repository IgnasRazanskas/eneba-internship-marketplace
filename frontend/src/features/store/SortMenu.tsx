import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { ArrowDownWideNarrow, Check, ChevronUp } from "lucide-react";

import type { Option } from "../../api/catalog";
import { usePopover } from "../../lib/usePopover";

type Props = {
  value: string;
  options: Option[]; // labels come from the API
  onChange: (value: string) => void;
};

/**
 * The store's sort control, like Eneba's: the current order as a text button with a sort icon, opening a
 * white list of orders with a check mark on the current one. Up/Down move between the options, Escape
 * closes; picking one changes the URL, which closes the list (usePopover closes on navigation).
 */
export function SortMenu({ value, options, onChange }: Props) {
  const { open, setOpen, containerRef, buttonRef } = usePopover();
  const listId = useId();
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = options.find((o) => o.value === value) ?? options[0];

  // Opening the list moves focus to the current option, so keyboard users can go on from there.
  useEffect(() => {
    if (open) itemRefs.current[options.findIndex((o) => o.value === value)]?.focus();
  }, [open, options, value]);

  function handleKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const index = itemRefs.current.findIndex((el) => el === document.activeElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    itemRefs.current[(index + step + options.length) % options.length]?.focus();
  }

  function pick(next: string) {
    setOpen(false);
    buttonRef.current?.focus();
    if (next !== value) onChange(next);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex items-center gap-2 font-bold hover:text-accent"
      >
        <ArrowDownWideNarrow className="size-5" aria-hidden="true" />
        <span className="sr-only">Sort by: </span>
        {current?.label}
        <ChevronUp className={`size-4 transition-transform ${open ? "" : "rotate-180"}`} aria-hidden="true" />
      </button>

      {open && (
        <ul
          id={listId}
          aria-label="Sort by"
          onKeyDown={handleKeyDown}
          className="absolute top-full right-0 z-30 mt-3 w-64 bg-menu py-2 text-on-menu shadow-2xl shadow-black/40"
        >
          {/* The little arrow pointing at the button, as on Eneba. */}
          <span className="absolute -top-1.5 right-6 size-3 rotate-45 bg-menu" aria-hidden="true" />
          {options.map((option, i) => {
            const selected = option.value === value;
            return (
              <li key={option.value}>
                <button
                  ref={(el) => {
                    itemRefs.current[i] = el;
                  }}
                  type="button"
                  onClick={() => pick(option.value)}
                  aria-pressed={selected}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm font-bold hover:bg-menu-hover focus-visible:bg-menu-hover focus-visible:outline-none"
                >
                  {option.label}
                  {selected && <Check className="size-4 text-success" strokeWidth={3} aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
