import { useId, type ReactNode } from "react";
import { ChevronUp } from "lucide-react";

import type { Facets } from "../../api/catalog";
import { Drawer } from "../../components/Drawer";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { usePopover } from "../../lib/usePopover";
import { FacetOptions, PriceForm } from "./FilterSidebar";
import type { FilterGroup, StoreParams } from "./useStoreParams";

const WIDE_QUERY = "(min-width: 1024px)"; // Tailwind's lg

const listGroups = [
  { group: "type", title: "Type" },
  { group: "platform", title: "Platform" },
  { group: "region", title: "Region" },
] as const;

/**
 * The active filters above the results, like Eneba's: one pill per filter group that has something on
 * ("Platform (1)"), then "Clear all". A pill opens the same options as that group in the sidebar, so a
 * filter can be changed right where its pill is. Nothing shows while no filter is on.
 */
export function ActiveFilters({ facets, params }: { facets: Facets; params: StoreParams }) {
  const priceCount = Number(params.minPriceCents !== null) + Number(params.maxPriceCents !== null);
  const lists = listGroups
    .map((g) => ({ ...g, count: params.selected(g.group).length }))
    .filter((g) => g.count > 0);

  if (priceCount === 0 && lists.length === 0) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3" role="group" aria-label="Active filters">
      {priceCount > 0 && (
        <FilterPill title="Price" count={priceCount} group="price" params={params}>
          <PriceForm
            key={`${params.minPriceCents}-${params.maxPriceCents}`}
            minCents={params.minPriceCents}
            maxCents={params.maxPriceCents}
            onApply={params.setPriceRange}
          />
        </FilterPill>
      )}
      {lists.map((g) => (
        <FilterPill key={g.group} title={g.title} count={g.count} group={g.group} params={params}>
          <FacetOptions param={g.group} values={facets[g.group]} params={params} />
        </FilterPill>
      ))}
      <button type="button" onClick={params.clearFilters} className="font-semibold text-accent hover:underline">
        Clear all
      </button>
    </div>
  );
}

type FilterPillProps = {
  title: string;
  count: number;
  group: FilterGroup;
  params: StoreParams;
  children: ReactNode;
};

/**
 * "Platform (1) ⌄": opens the group's options (a dropdown on wide screens, a bottom sheet on phones and
 * tablets); its own "Clear all" removes just this group.
 */
function FilterPill({ title, count, group, params, children }: FilterPillProps) {
  // Ticking an option changes the URL's query string; the dropdown stays open for the next one.
  const { open, setOpen, containerRef, buttonRef } = usePopover({ keepOpenOnQueryChange: true });
  const panelId = useId();
  const sheetTitleId = useId();
  const wide = useMediaQuery(WIDE_QUERY); // lg and up: a dropdown under the pill; below: a bottom sheet

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={wide ? panelId : undefined}
        aria-haspopup={wide ? undefined : "dialog"}
        className="flex items-center gap-1.5 rounded-full bg-card px-4 py-1.5 text-sm font-semibold transition-colors hover:bg-card-hover"
      >
        {title} ({count})
        <ChevronUp className={`size-4 transition-transform ${open ? "" : "rotate-180"}`} aria-hidden="true" />
      </button>

      {open && wide && (
        <div
          id={panelId}
          role="group"
          aria-label={`${title} filter`}
          className="absolute top-full left-0 z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] bg-surface shadow-2xl shadow-black/40"
        >
          <div className="max-h-72 overflow-y-auto p-4">{children}</div>
          <div className="border-t border-border p-3 text-center">
            <button
              type="button"
              onClick={() => params.clearGroup(group)}
              className="font-semibold text-accent hover:underline"
            >
              Clear all
            </button>
          </div>
        </div>
      )}

      {/* Phones and tablets: the same options in a sheet that slides up from the bottom, like Eneba's. */}
      {!wide && (
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          side="bottom"
          titleId={sheetTitleId}
          title={<h2 className="text-xl font-extrabold">{title}</h2>}
          className="bg-surface"
          footer={
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => params.clearGroup(group)}
                className="h-11 rounded-button border border-text font-bold transition-colors hover:border-accent hover:bg-outline-hover"
              >
                Clear all
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-11 rounded-button bg-accent font-bold text-on-accent transition-colors hover:bg-accent-hover"
              >
                Show results
              </button>
            </div>
          }
        >
          <div className="px-5 py-4">{children}</div>
        </Drawer>
      )}
    </div>
  );
}
