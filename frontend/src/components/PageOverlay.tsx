/**
 * Darkens the whole page behind an open header popup (search, cart). Render it inside the popup's
 * container, before the popup itself, and give that container a z-index so the popup and its button stay
 * above the overlay while the rest of the page goes dark.
 * `onClose` runs on click (not on press), so the click is used up here and never reaches what is underneath.
 */
export function PageOverlay({ onClose }: { onClose?: () => void }) {
  return <div className="fixed inset-0 bg-overlay" aria-hidden="true" onClick={onClose} />;
}
