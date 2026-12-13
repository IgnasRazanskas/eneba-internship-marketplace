import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronUp } from "lucide-react";

import type { FacetValue, Facets } from "../../api/catalog";
import { centsToEuros, eurosToCents } from "../../lib/money";
import type { ListParam, StoreParams } from "./useStoreParams";

type Props = {
  facets: Facets;
  params: StoreParams;
};

export function FilterSidebar({ facets, params }: Props) {
  return (
    <aside className="flex flex-col gap-4" aria-label="Filters">
      <PriceFilter
        // Re-mount (and so reset the inputs) whenever the URL's price range changes, e.g. on "Clear filters".
        key={`${params.minPriceCents}-${params.maxPriceCents}`}
        minCents={params.minPriceCents}
        maxCents={params.maxPriceCents}
        onApply={params.setPriceRange}
      />
      <FacetGroup title="Type" param="type" values={facets.type} params={params} />
      <FacetGroup title="Platform" param="platform" values={facets.platform} params={params} />
      <FacetGroup title="Region" param="region" values={facets.region} params={params} />
    </aside>
  );
}

type FilterPanelProps = {
  title: string;
  /** How many of this group's options are on; shown as a yellow bubble next to the title when above 0. */
  activeCount: number;
  children: ReactNode;
};

/** A filter group, like Eneba's: the title row (with the active count) folds the group open and closed. */
function FilterPanel({ title, activeCount, children }: FilterPanelProps) {
  const [open, setOpen] = useState(true);
  const contentId = useId();

  return (
    <section className="rounded-card bg-surface p-4">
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
};

function FacetGroup({ title, param, values, params }: FacetGroupProps) {
  const selected = params.selected(param);
  // Hide options that would give zero results, unless the user already ticked them.
  const visible = values.filter((v) => v.count > 0 || selected.includes(v.value));
  if (visible.length === 0) return null; // e.g. a search with no results: no empty panel

  return (
    <FilterPanel title={title} activeCount={selected.length}>
      <ul className="flex flex-col gap-3">
        {visible.map((v) => (
          <li key={v.value}>
            <label className="flex cursor-pointer items-center gap-3 font-semibold">
              <Checkbox checked={selected.includes(v.value)} onChange={() => params.toggle(param, v.value)} />
              <span className="flex-1">{v.label}</span>
              <span className="text-sm font-bold">{v.count}</span>
            </label>
          </li>
        ))}
      </ul>
    </FilterPanel>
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
};

/** Users type euros; the URL and API use cents. Applied on Enter or the button. */
function PriceFilter({ minCents, maxCents, onApply }: PriceFilterProps) {
  const [min, setMin] = useState(minCents === null ? "" : centsToEuros(minCents));
  const [max, setMax] = useState(maxCents === null ? "" : centsToEuros(maxCents));

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onApply(eurosToCents(min), eurosToCents(max));
  }

  const inputClass =
    "h-9 w-full rounded-field border border-border bg-field px-2 text-sm focus:border-text focus:outline-none";

  return (
    <FilterPanel title="Price (EUR)" activeCount={Number(minCents !== null) + Number(maxCents !== null)}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <input
            className={inputClass}
            inputMode="decimal"
            placeholder="Min"
            aria-label="Minimum price in euros"
            value={min}
            onChange={(e) => setMin(e.target.value)}
          />
          <span className="text-text-subtle">–</span>
          <input
            className={inputClass}
            inputMode="decimal"
            placeholder="Max"
            aria-label="Maximum price in euros"
            value={max}
            onChange={(e) => setMax(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className="h-9 rounded-button border border-border-strong text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
        >
          Apply
        </button>
      </form>
    </FilterPanel>
  );
}
