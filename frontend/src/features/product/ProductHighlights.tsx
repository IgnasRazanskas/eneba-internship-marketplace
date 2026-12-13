import type { ReactNode } from "react";

import type { ProductDetail } from "../../api/catalog";
import { CheckCircleIcon, KeyIcon, MonitorIcon } from "./icons";

type Props = {
  product: ProductDetail;
  /** Opens the "Activation guide" tab and scrolls to it. */
  onShowActivationGuide: () => void;
};

/** The three things a buyer checks before buying a key: where it works, where to redeem it, what they get. */
export function ProductHighlights({ product, onShowActivationGuide }: Props) {
  return (
    <ul className="flex flex-col gap-5">
      <Highlight icon={<CheckCircleIcon className="size-8 text-region" />} title={product.region.label}>
        <p>{product.regionNote}</p>
      </Highlight>

      <Highlight icon={<MonitorIcon />} title={product.platform.label}>
        <p>{product.activation.summary}</p>
        <button type="button" className="font-semibold text-accent hover:underline" onClick={onShowActivationGuide}>
          See the activation guide
        </button>
      </Highlight>

      <Highlight icon={<KeyIcon />} title="Digital key">
        <p>A digital code, not a physical copy.</p>
        <p className="font-semibold text-region">Delivered instantly after payment</p>
      </Highlight>
    </ul>
  );
}

function Highlight({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex size-10 shrink-0 items-start justify-center">{icon}</span>
      <div className="text-sm text-text-muted">
        <p className="text-base font-bold text-text">{title}</p>
        {children}
      </div>
    </li>
  );
}
