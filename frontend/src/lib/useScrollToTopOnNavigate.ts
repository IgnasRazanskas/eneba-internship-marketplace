import { useEffect } from "react";
import { useLocation } from "react-router";

/**
 * Opening another page (e.g. a related product at the bottom of a product page) starts at the top.
 * Only the path counts: changing store filters or the page number in the query string keeps the scroll.
 */
export function useScrollToTopOnNavigate() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
}
