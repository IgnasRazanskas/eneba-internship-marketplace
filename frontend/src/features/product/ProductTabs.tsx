import { useRef, type KeyboardEvent } from "react";

import type { ProductDetail } from "../../api/catalog";

export type ProductTab = "description" | "activation";

const tabs: { id: ProductTab; label: string }[] = [
  { id: "description", label: "Description" },
  { id: "activation", label: "Activation guide" },
];

type Props = {
  product: ProductDetail;
  activeTab: ProductTab;
  onChange: (tab: ProductTab) => void;
};

/**
 * "Description" and "Activation guide" in one panel. The active tab is controlled by the page,
 * so the "See the activation guide" link near the title can open it.
 * Follows the WAI-ARIA tabs pattern: arrow keys move between tabs, only the active tab is in the tab order.
 */
export function ProductTabs({ product, activeTab, onChange }: Props) {
  const tabRefs = useRef<Record<ProductTab, HTMLButtonElement | null>>({ description: null, activation: null });

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const index = tabs.findIndex((t) => t.id === activeTab);
    const step = e.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(index + step + tabs.length) % tabs.length].id;
    onChange(next);
    tabRefs.current[next]?.focus();
  }

  return (
    // Same box color as the offer rows. The selected tab shares it, so it reads as one piece with the panel;
    // the other tabs sit on the page background.
    <div>
      <div role="tablist" aria-label="Product information" className="flex" onKeyDown={onKeyDown}>
        {tabs.map((tab) => {
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`px-5 py-4 text-sm font-bold ${selected ? "bg-offer text-text" : "text-text-muted hover:text-text"}`}
              onClick={() => onChange(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`} className="bg-offer p-6">
        {activeTab === "description" ? (
          <>
            <h3 className="text-lg font-bold">{product.name}</h3>
            <p className="mt-3 leading-relaxed text-text-muted">{product.description}</p>
          </>
        ) : (
          <>
            <h3 className="text-lg font-bold">{product.activation.summary}</h3>
            <ol className="mt-4 flex flex-col gap-3">
              {product.activation.steps.map((step, i) => (
                <li key={step} className="flex gap-3 text-text-muted">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-on-accent">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
