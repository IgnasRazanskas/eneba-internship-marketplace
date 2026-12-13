import { Navigate, Route, Routes } from "react-router";

import { Layout } from "./components/layout/Layout";
import { StorePage } from "./features/store/StorePage";
import { ProductPage } from "./features/product/ProductPage";
import { NotFoundPage } from "./features/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* The block-based homepage arrives in a later phase; until then "/" opens the store. */}
        <Route index element={<Navigate to="/store" replace />} />
        <Route path="store" element={<StorePage />} />
        <Route path="product/:slug" element={<ProductPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
