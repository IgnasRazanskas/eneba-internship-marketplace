import { useLocation } from "react-router";

/** Shortcuts into the store: the category bar on wide screens, the side menu on phones and tablets. */
export const categoryLinks = [
  { label: "All products", to: "/store" },
  { label: "Games", to: "/store?type=game" },
  { label: "Gift cards", to: "/store?type=gift_card" },
  { label: "DLC", to: "/store?type=dlc" },
  { label: "Subscriptions", to: "/store?type=subscription" },
];

/** True when the current URL is exactly `to`, path AND query string ("/store?type=game" ≠ "/store"). */
export function useIsCurrentLink(): (to: string) => boolean {
  const location = useLocation();
  return (to) => location.pathname + location.search === to;
}
