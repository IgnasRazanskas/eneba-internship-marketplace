import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

type Props = {
  open: boolean;
  onClose: () => void;
  /** The drawer's heading, also its accessible name. */
  title: ReactNode;
  titleId: string;
  /** Stays at the bottom while the content scrolls (e.g. "Show results"). */
  footer?: ReactNode;
  /** Background color class; the default is the page color. */
  className?: string;
  children: ReactNode;
};

/**
 * A panel that slides in from the left on small screens (the phone menu, the store filters), like Eneba's.
 * Built on a native <dialog> opened with showModal(): the browser keeps focus inside, closes it on Escape
 * and makes the page behind inert; the CSS darkens the page (::backdrop) and stops it scrolling.
 * A click on the darkened page closes it too.
 */
export function Drawer({ open, onClose, title, titleId, footer, className = "bg-page", children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape, or close() above: tell the parent, so its state matches.
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> element itself, not on its content.
      onClick={(e) => e.target === ref.current && onClose()}
      // m-0 + max-*-none undo the browser's centered-dialog defaults; `open:flex` because a closed dialog
      // must keep the browser's display: none.
      className={`m-0 h-dvh max-h-none w-[min(25rem,88vw)] max-w-none animate-drawer-in flex-col p-0 text-text backdrop:bg-overlay open:flex ${className}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-5 py-4">
        <div id={titleId} className="min-w-0">
          {title}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1 hover:text-accent">
          <X className="size-6" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">{children}</div>

      {footer && <div className="shrink-0 border-t border-border p-5">{footer}</div>}
    </dialog>
  );
}
