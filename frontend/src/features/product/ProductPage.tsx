import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";

import { fetchProduct, type ProductDetail } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { ProductCover } from "../../components/ProductCover";
import { formatDate } from "../../lib/date";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { NotFoundPage } from "../NotFoundPage";
import { ChevronRightIcon } from "./icons";
import { OfferList } from "./OfferList";
import { PriceBox } from "./PriceBox";
import { ProductHighlights } from "./ProductHighlights";
import { ProductTabs, type ProductTab } from "./ProductTabs";
import { RelatedList, RelatedProducts } from "./RelatedProducts";

/** How many similar products a sold-out product lists beside its box; the bottom section shows the next ones. */
const RELATED_BESIDE_SOLD_OUT = 3;

/** /product/:slug — product details, the offers from every seller to compare, and similar products. */
export function ProductPage() {
  const { slug = "" } = useParams();
  const query = useQuery({
    queryKey: ["product", slug],
    queryFn: ({ signal }) => fetchProduct(slug, signal),
  });
  useDocumentTitle(query.data?.name);

  if (query.isPending) {
    return <ProductPageSkeleton />;
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundPage />;
    return (
      <div className="bg-card p-8 text-center">
        <p className="font-semibold">Couldn't load this product: {query.error.message}</p>
        <button
          className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
          onClick={() => query.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  // key: going from one product to another (e.g. via "You might also like") starts with fresh page state.
  return <ProductView key={query.data.slug} product={query.data} />;
}

function ProductView({ product }: { product: ProductDetail }) {
  const [activeTab, setActiveTab] = useState<ProductTab>("description");
  const tabsRef = useRef<HTMLDivElement>(null);
  const soldOut = product.offers.length === 0;

  function showActivationGuide() {
    setActiveTab("activation");
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div>
      <Breadcrumbs product={product} />

      {/*
        Two columns on large screens: everything on the left, the price box on the right (sticky).
        On small screens the price box comes right after the title block, before the offer list.
      */}
      <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 sm:flex-row">
          <div className="w-48 shrink-0 self-start">
            <ProductCover product={product} />
          </div>
          <div className="min-w-0">
            <h1 className="text-3xl leading-tight font-extrabold">{product.name}</h1>
            <p className="mt-2 mb-6 flex flex-wrap gap-x-3 text-sm font-bold uppercase">
              <span>{product.platform.label}</span>
              <span className="text-region">{product.region.label}</span>
            </p>
            <ProductHighlights product={product} onShowActivationGuide={showActivationGuide} />
          </div>
        </div>

        <aside className="lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Price">
          <PriceBox product={product} />
          {/* Sold out: the first similar products go right under the box, where the buy buttons would be. */}
          {soldOut && <RelatedList slug={product.slug} count={RELATED_BESIDE_SOLD_OUT} />}
        </aside>

        <div className="flex min-w-0 flex-col gap-12">
          {/* Sold out: no offers to compare, so no offers section. */}
          {!soldOut && <OfferList offers={product.offers} />}

          <div ref={tabsRef} className="scroll-mt-4">
            <ProductTabs product={product} activeTab={activeTab} onChange={setActiveTab} />
          </div>

          <OtherInformation product={product} />

          {soldOut ? (
            <RelatedProducts slug={product.slug} skip={RELATED_BESIDE_SOLD_OUT} limit={4} />
          ) : (
            <RelatedProducts slug={product.slug} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Store › Games › Elden Ring. The type crumb opens the store filtered to that type. */
function Breadcrumbs({ product }: { product: ProductDetail }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-text-muted">
        <li>
          <Link to="/store" className="hover:text-text">
            Store
          </Link>
        </li>
        <li className="flex items-center gap-1.5">
          <ChevronRightIcon />
          <Link to={`/store?type=${product.type.value}`} className="hover:text-text">
            {product.type.label}
          </Link>
        </li>
        <li className="flex min-w-0 items-center gap-1.5">
          <ChevronRightIcon />
          <span aria-current="page" className="truncate text-text">
            {product.name}
          </span>
        </li>
      </ol>
    </nav>
  );
}

function OtherInformation({ product }: { product: ProductDetail }) {
  const facts: [label: string, value: string][] = [
    ["Platform", product.platform.label],
    ["Region", product.region.label],
    ["Type", product.type.label],
  ];
  if (product.genre) facts.push(["Genre", product.genre]);
  if (product.releaseDate) facts.push(["Release date", formatDate(product.releaseDate)]);

  return (
    <section aria-labelledby="other-info-heading">
      <h2 id="other-info-heading" className="mb-4 text-xl font-extrabold">
        Other information
      </h2>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 bg-offer p-6 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-right text-text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ProductPageSkeleton() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading product">
      <div className="h-4 w-64 bg-card" />
      <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-6 sm:flex-row">
            <div className="aspect-[3/4] w-48 shrink-0 bg-card" />
            <div className="flex flex-1 flex-col gap-3">
              <div className="h-8 w-3/4 bg-card" />
              <div className="h-4 w-1/3 bg-card" />
              <div className="mt-4 h-12 w-2/3 bg-card" />
              <div className="h-12 w-2/3 bg-card" />
              <div className="h-12 w-2/3 bg-card" />
            </div>
          </div>
          <div className="h-24 bg-card" />
          <div className="h-24 bg-card" />
        </div>
        <div className="h-52 bg-card" />
      </div>
    </div>
  );
}
