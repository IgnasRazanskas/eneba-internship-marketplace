import { BRAND_NAME } from "../../config";

export function Footer() {
  return (
    <footer className="bg-card">
      <div className="mx-auto max-w-page px-4 py-8 text-sm text-text-muted">
        <p className="text-lg font-extrabold text-text lowercase">{BRAND_NAME}</p>
        <p className="mt-2 max-w-2xl">
          Demo marketplace built for an internship assignment. Not affiliated with any real store — all
          products are listed by fictional sellers, every key is fake and no real money is involved.
        </p>
        <p className="mt-4 text-text-subtle">© {new Date().getFullYear()} Demo project</p>
      </div>
    </footer>
  );
}
