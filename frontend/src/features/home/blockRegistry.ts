import type { ComponentType } from "react";

import type { HomepageBlock } from "../../api/homepage";
import { HeroBannerBlock } from "./blocks/HeroBannerBlock";
import { BestSellersBlock, DealsBlock, NewReleasesBlock } from "./blocks/ProductRowBlock";

/** Every block component gets its entry from GET /api/homepage and loads its own content. */
export type BlockProps = {
  block: HomepageBlock;
};

/**
 * Block type (homepage_blocks.type) → the component that renders it. Adding a block type = a backend
 * package + endpoint, a component, and one line here. A Map rather than an object literal, so a type such
 * as "constructor" can't accidentally match something inherited from Object.prototype.
 */
const blockComponents = new Map<string, ComponentType<BlockProps>>([
  ["hero_banner", HeroBannerBlock],
  ["best_sellers", BestSellersBlock],
  ["deals", DealsBlock],
  ["new_releases", NewReleasesBlock],
]);

/** The component for a block type, or undefined for types this frontend doesn't know (they are skipped). */
export function blockComponentFor(type: string): ComponentType<BlockProps> | undefined {
  return blockComponents.get(type);
}
