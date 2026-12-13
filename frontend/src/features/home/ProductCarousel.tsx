import { useCallback, useEffect, useRef, useState } from "react";

import type { ProductSummary } from "../../api/catalog";
import { ProductCard, ProductCardSkeleton } from "../store/ProductCard";

// One row of cards: 2 visible on phones up to 5 on wide screens (like Eneba), the rest scroll sideways.
// Each column width is (100% - the gaps between visible cards) / visible cards; gap-4 = 1rem.
const rowClass =
  "grid grid-flow-col gap-4 auto-cols-[calc((100%-1rem)/2)] sm:auto-cols-[calc((100%-2rem)/3)] " +
  "lg:auto-cols-[calc((100%-3rem)/4)] xl:auto-cols-[calc((100%-4rem)/5)]";

/** A horizontally scrolling row of product cards, with arrow buttons on wider screens. */
export function ProductCarousel({ products }: { products: ProductSummary[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const [canScroll, setCanScroll] = useState({ back: false, forward: false });

  // Arrows only appear when there is something to scroll to, so they are never dead buttons.
  const updateArrows = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    setCanScroll({
      back: list.scrollLeft > 1,
      forward: list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    updateArrows();
    // Resizing the window changes how many cards fit.
    const observer = new ResizeObserver(updateArrows);
    observer.observe(list);
    return () => observer.disconnect();
  }, [updateArrows, products]);

  function scrollByPage(direction: 1 | -1) {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="relative">
      <ul
        ref={listRef}
        onScroll={updateArrows}
        className={`${rowClass} scrollbar-none snap-x snap-mandatory overflow-x-auto`}
      >
        {products.map((product) => (
          <li key={product.id} className="flex snap-start">
            <ProductCard product={product} />
          </li>
        ))}
      </ul>

      {canScroll.back && <ArrowButton direction="back" onClick={() => scrollByPage(-1)} />}
      {canScroll.forward && <ArrowButton direction="forward" onClick={() => scrollByPage(1)} />}
    </div>
  );
}

function ArrowButton({ direction, onClick }: { direction: "back" | "forward"; onClick: () => void }) {
  const isBack = direction === "back";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isBack ? "Scroll back" : "Scroll forward"}
      className={`absolute top-1/3 hidden size-11 items-center justify-center rounded-full border border-border-strong bg-card text-text shadow-lg hover:bg-card-hover md:flex ${
        isBack ? "-left-5" : "-right-5"
      }`}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
        <path d={isBack ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** Placeholder row while a block loads. */
export function ProductCarouselSkeleton({ count }: { count: number }) {
  return (
    <div className={`${rowClass} overflow-hidden`}>
      {Array.from({ length: count }, (_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}
