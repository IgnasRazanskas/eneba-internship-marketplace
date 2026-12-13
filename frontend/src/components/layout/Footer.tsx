import { BRAND_NAME, DISCLAIMER } from "../../config";

export function Footer() {
  return (
    <footer className="bg-card">
      <div className="mx-auto max-w-page px-4 py-8 text-sm text-text-muted">
        <p className="text-lg font-extrabold text-text lowercase">{BRAND_NAME}</p>
        <p className="mt-2 font-semibold text-text">{DISCLAIMER}</p>
        <p className="mt-1 max-w-2xl">
          All products are listed by fictional sellers, every key is fake and no real money is involved.
        </p>
        <p className="mt-4 text-text-subtle">© {new Date().getFullYear()} {BRAND_NAME}</p>
      </div>
    </footer>
  );
}
