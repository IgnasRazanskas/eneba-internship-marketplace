import { useState, type FormEvent, type ReactNode } from "react";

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

function FilterPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-card bg-surface p-4">
      <h2 className="mb-3 text-sm font-bold">{title}</h2>
      {children}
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
    <FilterPanel title={title}>
      <ul className="flex flex-col gap-2">
        {visible.map((v) => (
          <li key={v.value}>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={selected.includes(v.value)}
                onChange={() => params.toggle(param, v.value)}
              />
              <span className="flex-1">{v.label}</span>
              <span className="text-xs text-text-subtle">{v.count}</span>
            </label>
          </li>
        ))}
      </ul>
    </FilterPanel>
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
    <FilterPanel title="Price (EUR)">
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
          className="h-9 rounded-button border border-border-strong text-sm font-bold hover:bg-text hover:text-card"
        >
          Apply
        </button>
      </form>
    </FilterPanel>
  );
}
