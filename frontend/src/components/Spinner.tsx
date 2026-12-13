type Props = {
  /** Read out by screen readers; also shown under the ring when `showLabel` is set. */
  label: string;
  showLabel?: boolean;
  /** "onAccent" draws the ring in the dark text color, for use inside a yellow button. */
  tone?: "default" | "onAccent";
  className?: string;
};

/** A loading ring like Eneba's: a faint full circle with a moving arc. */
export function Spinner({ label, showLabel = false, tone = "default", className = "size-10" }: Props) {
  const arc = tone === "onAccent" ? "text-on-accent" : "text-accent";

  return (
    <span role="status" className="inline-flex flex-col items-center gap-3">
      <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2.5" className="opacity-25" />
        <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="2.5" className={arc} />
      </svg>
      <span className={showLabel ? "text-sm text-text-muted" : "sr-only"}>{label}</span>
    </span>
  );
}
