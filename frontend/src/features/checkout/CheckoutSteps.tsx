import { CheckIcon } from "../cart/icons";

const steps = ["Cart", "Payment", "Get your keys"];

type Props = {
  /** The step the buyer is on (1-based); earlier steps show a check mark. */
  current: 1 | 2 | 3;
  /** Marks the current step as finished too (the keys are delivered). */
  done?: boolean;
  className?: string;
};

/**
 * Eneba's checkout progress bar: (1) Cart ——— (2) Payment ——— (3) Get your keys.
 * Shown in the checkout header, and on the order page right after paying.
 * On narrow screens only the current step's label is shown, so the bar fits.
 */
export function CheckoutSteps({ current, done = false, className = "" }: Props) {
  return (
    <ol className={`flex items-center gap-3 text-sm font-semibold ${className}`} aria-label="Checkout progress">
      {steps.map((label, i) => {
        const step = i + 1;
        const finished = step < current || (done && step === current);
        const active = step === current && !done;

        return (
          <li key={label} className={`flex items-center gap-3 ${step < steps.length ? "flex-1" : ""}`}>
            <span className="flex shrink-0 items-center gap-2" aria-current={active ? "step" : undefined}>
              <span
                className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${
                  finished || active ? "bg-success text-text" : "bg-text/20 text-text-muted"
                }`}
              >
                {finished ? <CheckIcon className="size-4" /> : step}
              </span>
              <span
                className={`${finished || active ? "text-success" : "text-text-subtle"} ${active ? "" : "sr-only sm:not-sr-only"}`}
              >
                {label}
                {finished && <span className="sr-only"> (done)</span>}
              </span>
            </span>
            {step < steps.length && <span className="h-px flex-1 bg-border-strong/40" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
