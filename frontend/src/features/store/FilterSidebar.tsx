import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronUp } from "lucide-react";

import type { FacetValue, Facets, Option } from "../../api/catalog";
import { centsToEuros, eurosToCents } from "../../lib/money";
import type { ListParam, StoreParams } from "./useStoreParams";

/**
 * "sidebar": separate boxes in the left column (wide screens).
 * "drawer": sections divided by lines, inside the phone and tablet "Sort and filter" drawer.
 */
type Variant = "sidebar" | "drawer";

const panelClass: Record<Variant, string> = {
  sidebar: "bg-surface px-5 py-5",
  drawer: "border-b border-border px-5 py-4",
};

type Props = {
  facets: Facets;
  params: StoreParams;
  variant?: Variant;
  className?: string;
};

export function FilterSidebar({ facets, params, variant = "sidebar", className = "" }: Props) {
  const panel = panelClass[variant];
  return (
    // In the sidebar the groups form one box, split by thin lines of the page color (a 2px gap).
    <aside className={`flex flex-col ${variant === "sidebar" ? "gap-0.5" : ""} ${className}`} aria-label="Filters">
      <PriceFilter
        // Re-mount (and so reset the inputs) whenever the URL's price range changes, e.g. on "Clear filters".
        key={`${params.minPriceCents}-${params.maxPriceCents}`}
        minCents={params.minPriceCents}
        maxCents={params.maxPriceCents}
        onApply={params.setPriceRange}
        panel={panel}
      />
      <FacetGroup title="Type" param="type" values={facets.type} params={params} panel={panel} />
      <FacetGroup title="Platform" param="platform" values={facets.platform} params={params} panel={panel} />
      <FacetGroup title="Region" param="region" values={facets.region} params={params} panel={panel} />
    </aside>
  );
}

/** How many filter options are on in total: the number on the phone and tablet "Filters" button. */
export function activeFilterCount(params: StoreParams): number {
  return (
    params.selected("type").length +
    params.selected("platform").length +
    params.selected("region").length +
    Number(params.minPriceCents !== null) +
    Number(params.maxPriceCents !== null)
  );
}

/** The sort orders as radio buttons, for the "Sort and filter" drawer (wide screens use <SortMenu />). */
export function SortRadios({ value, options, onChange }: { value: string; options: Option[]; onChange: (v: string) => void }) {
  const name = useId();
  return (
    <FilterPanel title="Sort by" activeCount={0} className={panelClass.drawer}>
      <ul className="flex flex-col gap-3">
        {options.map((option) => (
          <li key={option.value}>
            <label className="flex cursor-pointer items-center gap-3 font-semibold">
              <span className="relative flex size-5 shrink-0">
                <input
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={option.value === value}
                  onChange={() => onChange(option.value)}
                  className="peer size-5 cursor-pointer appearance-none rounded-full border-2 border-text"
                />
                {/* The yellow dot of the selected order. */}
                <span className="pointer-events-none absolute inset-0 m-auto hidden size-2.5 rounded-full bg-accent peer-checked:block" />
              </span>
              {option.label}
            </label>
          </li>
        ))}
      </ul>
    </FilterPanel>
  );
}

type FilterPanelProps = {
  title: string;
  /** How many of this group's options are on; shown as a yellow bubble next to the title when above 0. */
  activeCount: number;
  /** The panel's box: a separate box in the sidebar, a section with a divider line in the drawer. */
  className: string;
  children: ReactNode;
};

/** A filter group, like Eneba's: the title row (with the active count) folds the group open and closed. */
function FilterPanel({ title, activeCount, className, children }: FilterPanelProps) {
  const [open, setOpen] = useState(true);
  const contentId = useId();

  return (
    <section className={className}>
      <h2>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={contentId}
          className="flex w-full items-center gap-2 text-left text-lg font-extrabold"
        >
          <span className="flex-1">{title}</span>
          {activeCount > 0 && (
            <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-on-accent">
              {activeCount}
              <span className="sr-only"> selected</span>
            </span>
          )}
          <ChevronUp
            className={`size-5 shrink-0 transition-transform ${open ? "" : "rotate-180"}`}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div id={contentId} hidden={!open} className="mt-3">
        {children}
      </div>
    </section>
  );
}

type FacetGroupProps = {
  title: string;
  param: ListParam;
  values: FacetValue[];
  params: StoreParams;
  panel: string;
};

function FacetGroup({ title, param, values, params, panel }: FacetGroupProps) {
  if (visibleOptions(param, values, params).length === 0) return null; // e.g. a search with no results: no empty panel

  return (
    <FilterPanel title={title} activeCount={params.selected(param).length} className={panel}>
      <FacetOptions param={param} values={values} params={params} />
    </FilterPanel>
  );
}

/** The options worth listing: those that would give results, plus any the user already ticked. */
function visibleOptions(param: ListParam, values: FacetValue[], params: StoreParams): FacetValue[] {
  const selected = params.selected(param);
  return values.filter((v) => v.count > 0 || selected.includes(v.value));
}

/** One filter group's options as checkboxes with result counts. Used by the sidebar, drawer and filter pills. */
export function FacetOptions({ param, values, params }: { param: ListParam; values: FacetValue[]; params: StoreParams }) {
  const selected = params.selected(param);
  return (
    <ul className="flex flex-col gap-3">
      {visibleOptions(param, values, params).map((v) => (
        <li key={v.value}>
          <label className="flex cursor-pointer items-center gap-3 font-semibold">
            <Checkbox checked={selected.includes(v.value)} onChange={() => params.toggle(param, v.value)} />
            <span className="flex-1">{v.label}</span>
            <span className="text-sm font-semibold text-text-muted">{v.count}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/**
 * A real checkbox (keyboard, screen readers and the label click all work as usual) drawn as Eneba's:
 * a white-outlined square that turns yellow with a dark tick when checked.
 */
function Checkbox({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <span className="relative flex size-5 shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="peer size-5 cursor-pointer appearance-none rounded-button border-2 border-text checked:border-accent checked:bg-accent"
      />
      <Check
        className="pointer-events-none absolute inset-0 m-auto hidden size-4 text-on-accent peer-checked:block"
        strokeWidth={3}
        aria-hidden="true"
      />
    </span>
  );
}

type PriceFilterProps = {
  minCents: number | null;
  maxCents: number | null;
  onApply: (min: number | null, max: number | null) => void;
  panel: string;
};

function PriceFilter({ minCents, maxCents, onApply, panel }: PriceFilterProps) {
  return (
    <FilterPanel
      title="Price (EUR)"
      activeCount={Number(minCents !== null) + Number(maxCents !== null)}
      className={panel}
    >
      <PriceForm minCents={minCents} maxCents={maxCents} onApply={onApply} />
    </FilterPanel>
  );
}

/**
 * Min and max price, like Eneba's: two fields and no button. Users type euros; the URL and API use cents.
 * The range is applied on Enter, or when focus leaves the two fields (not when it moves from Min to Max,
 * which would apply half a range and reset the form under the user's cursor).
 * Give it a key that changes with the price range, so the inputs reset when the URL's range changes.
 */
export function PriceForm({ minCents, maxCents, onApply }: Omit<PriceFilterProps, "panel">) {
  const [min, setMin] = useState(minCents === null ? "" : centsToEuros(minCents));
  const [max, setMax] = useState(maxCents === null ? "" : centsToEuros(maxCents));

  function apply() {
    const nextMin = eurosToCents(min);
    const nextMax = eurosToCents(max);
    if (nextMin !== minCents || nextMax !== maxCents) onApply(nextMin, nextMax);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      apply();
    }
  }

  const inputClass =
    "h-10 w-full rounded-field border border-filter-field-border bg-filter-field px-3 text-sm font-semibold " +
    "placeholder:text-text-subtle focus:border-text focus:outline-none";

  return (
    <div
      role="group"
      aria-label="Price range in euros"
      className="flex items-center gap-3"
      // Focus left both fields (relatedTarget is where it went; null when it left the page area).
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) apply();
      }}
    >
      <input
        className={inputClass}
        inputMode="decimal"
        enterKeyHint="done"
        placeholder="Min"
        aria-label="Minimum price in euros"
        value={min}
        onChange={(e) => setMin(e.target.value)}
        onKeyDown={handleKeyDown}
      />
      <span className="font-bold" aria-hidden="true">
        -
      </span>
      <input
        className={inputClass}
        inputMode="decimal"
        enterKeyHint="done"
        placeholder="Max"
        aria-label="Maximum price in euros"
        value={max}
        onChange={(e) => setMax(e.target.value)}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
}
