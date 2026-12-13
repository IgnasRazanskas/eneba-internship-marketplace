import { useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";
import { Link } from "react-router";

import { fetchHeroBanners, type Banner } from "../../../api/homepage";
import { hashToHue } from "../../../lib/hashHue";
import { BlockError, BlockSection } from "../BlockSection";
import type { BlockProps } from "../blockRegistry";

/** The promo banners at the top of the homepage: the first one large, the others stacked beside it. */
export function HeroBannerBlock({ block }: BlockProps) {
  const query = useQuery({
    queryKey: ["homepage", block.type],
    queryFn: ({ signal }) => fetchHeroBanners(signal),
  });

  if (query.isSuccess && query.data.items.length === 0) return null;

  return (
    <BlockSection title={block.title} fallbackLabel="Featured">
      {query.isPending ? (
        <HeroSkeleton />
      ) : query.isError ? (
        <BlockError onRetry={() => query.refetch()} />
      ) : (
        <HeroGrid banners={query.data.items} />
      )}
    </BlockSection>
  );
}

function HeroGrid({ banners }: { banners: Banner[] }) {
  const [featured, ...others] = banners;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <BannerTile banner={featured} featured className={others.length > 0 ? "lg:col-span-2" : "lg:col-span-3"} />
      {others.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          {others.map((banner) => (
            <BannerTile key={banner.id} banner={banner} />
          ))}
        </div>
      )}
    </div>
  );
}

type TileProps = {
  banner: Banner;
  featured?: boolean;
  className?: string;
};

function BannerTile({ banner, featured = false, className = "" }: TileProps) {
  return (
    <Link
      to={banner.linkUrl}
      className={`group relative isolate flex flex-col justify-end overflow-hidden p-6 ${
        featured ? "min-h-72 lg:min-h-96 lg:p-10" : "min-h-44"
      } ${className}`}
      style={bannerBackground(banner)}
    >
      {/* Decorative rings, in the spirit of Eneba's bold promo art. */}
      <span
        aria-hidden="true"
        className="absolute -top-16 -right-16 -z-10 size-72 rounded-full border-[40px] border-text/10 transition-transform duration-500 group-hover:scale-110"
      />
      <span aria-hidden="true" className="absolute -bottom-24 left-1/3 -z-10 size-56 rounded-full bg-text/5" />

      <p className={`max-w-lg leading-tight font-extrabold ${featured ? "text-3xl lg:text-5xl" : "text-xl lg:text-2xl"}`}>
        {banner.title}
      </p>
      {banner.subtitle && (
        <p className={`mt-2 max-w-md text-text-muted ${featured ? "text-base lg:text-lg" : "text-sm"}`}>
          {banner.subtitle}
        </p>
      )}
      <span
        className={`mt-5 self-start rounded-button bg-accent font-bold text-on-accent group-hover:bg-accent-hover transition-colors ${
          featured ? "px-6 py-3" : "px-4 py-2 text-sm"
        }`}
      >
        {banner.ctaLabel}
      </span>
    </Link>
  );
}

/**
 * The banner's image under a dark fade (so the text stays readable), or, without an image, a gradient
 * whose hue comes from the title: blue to pink only, to stay in the brand's purple range.
 */
function bannerBackground(banner: Banner): CSSProperties {
  const hue = 230 + (hashToHue(banner.title) % 100);
  const gradient = `linear-gradient(135deg, hsl(${hue} 80% 55%), hsl(${hue + 30} 75% 28%))`;

  if (banner.imageUrl) {
    return {
      backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.7), transparent 70%), url("${banner.imageUrl}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  }
  return { backgroundImage: gradient };
}

/** Placeholder while the banners load, the same shape as the real grid. */
export function HeroSkeleton() {
  return (
    <div className="grid animate-pulse gap-4 lg:grid-cols-3" aria-hidden="true">
      <div className="min-h-72 bg-card lg:col-span-2 lg:min-h-96" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <div className="min-h-44 bg-card" />
        <div className="min-h-44 bg-card" />
      </div>
    </div>
  );
}
