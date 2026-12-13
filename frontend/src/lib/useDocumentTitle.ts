import { useEffect } from "react";

import { BRAND_NAME } from "../config";

/** Sets the browser tab title to "<title> | keyhub" while the calling page is shown. */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} | ${BRAND_NAME}`;
    return () => {
      document.title = BRAND_NAME;
    };
  }, [title]);
}
