import type { ProductSummary } from "../api/catalog";

type Props = {
  product: Pick<ProductSummary, "name" | "slug" | "coverUrl" | "platform">;
  className?: string;
  /** Draw the product name on generated covers. Turn off for small thumbnails, where it can't be read. */
  showName?: boolean;
};

/**
 * Product cover image. Seed products have no artwork (coverUrl is null), so we draw a
 * deterministic gradient from the slug with the product name on it instead.
 */
export function ProductCover({ product, className = "", showName = true }: Props) {
  if (product.coverUrl) {
    return (
      <img
        src={product.coverUrl}
        alt=""
        loading="lazy"
        className={`aspect-[3/4] w-full object-cover ${className}`}
      />
    );
  }

  const hue = hashToHue(product.slug);
  return (
    <div
      className={`flex aspect-[3/4] w-full items-start p-3 ${className}`}
      style={{
        background: `linear-gradient(150deg, hsl(${hue} 70% 45%), hsl(${(hue + 60) % 360} 65% 22%))`,
      }}
      aria-hidden="true"
    >
      {showName && (
        <span className="line-clamp-3 text-lg leading-tight font-extrabold text-text uppercase drop-shadow">
          {product.name}
        </span>
      )}
    </div>
  );
}

/** Same slug → same hue, so a product always gets the same colors. */
function hashToHue(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 360;
  }
  return hash;
}
