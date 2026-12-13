// Line icons for the cart and checkout. Decorative only (aria-hidden): nearby text says the same thing.
import type { ReactNode } from "react";

type IconProps = { className?: string };

function Svg({ className = "size-6", children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function CartIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M2.5 3.5h2.6l2.3 11.2h10.8l2.1-8H6.3" />
      <circle cx="9" cy="19.5" r="1.5" />
      <circle cx="17" cy="19.5" r="1.5" />
    </Svg>
  );
}

/** The cart with a check mark, from Eneba's "added to cart" dialog. */
export function CartAddedIcon(props: IconProps) {
  return (
    <svg className={props.className} viewBox="0 0 48 48" fill="none" strokeWidth="2.6" aria-hidden="true">
      <path d="M4 8h5l5 24h22l4-16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17" cy="40" r="3" stroke="currentColor" />
      <circle cx="33" cy="40" r="3" stroke="currentColor" />
      <path d="m20 17 5 5 10-11" className="stroke-success" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l1 13.5h9l1-13.5M10 10.5v6M14 10.5v6" />
    </Svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  );
}

export function KeyIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="15" r="4.5" />
      <path d="m11.2 11.8 8.3-8.3M16.5 6.5l2.5 2.5M14 9l2 2" />
    </Svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v5.5M12 7.5v.5" />
    </Svg>
  );
}
