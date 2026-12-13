import { useEffect, useState } from "react";

import { KeyIcon } from "../cart/icons";

/** "ABCDE-12345-FGHIJ" → "•••••-•••••-•••••": same shape, nothing readable. */
function mask(code: string): string {
  return code.replace(/[^-\s]/g, "•");
}

/**
 * One delivered key: hidden until "Reveal" (so it isn't exposed on a shared screen by accident), with a
 * "Copy" button that works whether it is shown or not. The code is already in this page's data; hiding it
 * is a convenience for the buyer, not a security boundary.
 */
export function KeyCode({ code, label }: { code: string; label: string }) {
  const [revealed, setRevealed] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  // Turn "Copied" back into "Copy" after a moment.
  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = setTimeout(() => setCopyState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
    } catch {
      // Clipboard blocked (permissions, insecure context): show the key so it can be selected by hand.
      setRevealed(true);
      setCopyState("failed");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 bg-field px-4 py-3">
      <KeyIcon className="size-5 shrink-0 text-text-muted" />
      <span className="sr-only">{label}:</span>
      <code className={`min-w-0 flex-1 font-mono text-base tracking-wider select-all ${revealed ? "" : "text-text-muted"}`}>
        {revealed ? (
          code
        ) : (
          <>
            <span aria-hidden="true">{mask(code)}</span>
            <span className="sr-only">hidden</span>
          </>
        )}
      </code>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setRevealed((v) => !v)}
          aria-pressed={revealed}
          className="rounded-button border border-text px-3 py-1.5 text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
        >
          {revealed ? "Hide" : "Reveal"}
        </button>
        <button
          type="button"
          onClick={copy}
          className="min-w-20 rounded-button bg-accent px-3 py-1.5 text-sm font-bold text-on-accent hover:bg-accent-hover transition-colors"
        >
          {copyState === "copied" ? "Copied!" : "Copy"}
        </button>
      </div>

      {/* Announces the result to screen readers; the button text alone may not be read out. */}
      <span role="status" className="sr-only">
        {copyState === "copied" ? "Key copied to the clipboard" : ""}
      </span>
      {copyState === "failed" && (
        <p className="w-full text-xs text-text-muted">Couldn't copy automatically. Select the key and copy it.</p>
      )}
    </div>
  );
}
