import { CheckIcon } from "../cart/icons";

const steps = ["Cart", "Payment", "Get your keys"];

/**
 * Eneba's checkout progress bar: 1 Cart — 2 Payment — 3 Get your keys.
 * `current` is the step the buyer is on (1-based); earlier steps show a check mark.
 * `done` marks the last step as finished too (the keys are delivered).
 */
export function CheckoutSteps({ current, done = false }: { current: 1 | 2 | 3; done?: boolean }) {
  return (
    <ol className="mb-8 flex items-center gap-3 text-sm font-semibold" aria-label="Checkout progress">
      {steps.map((label, i) => {
        const step = i + 1;
        const finished = step < current || (done && step === current);
        const active = step === current && !done;

        return (
          <li key={label} className={`flex items-center gap-3 ${step < steps.length ? "flex-1" : ""}`}>
            <span
              className="flex shrink-0 items-center gap-2"
              aria-current={active ? "step" : undefined}
            >
              <span
                className={`flex size-7 items-center justify-center rounded-full border-2 text-xs font-bold ${
                  finished
                    ? "border-success text-success"
                    : active
                      ? "border-success bg-success text-on-accent"
                      : "border-border text-text-subtle"
                }`}
              >
                {finished ? <CheckIcon className="size-4" /> : step}
              </span>
              <span className={finished || active ? "text-success" : "text-text-subtle"}>
                {label}
                {finished && <span className="sr-only"> (done)</span>}
              </span>
            </span>
            {step < steps.length && <span className="h-px flex-1 bg-border" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
