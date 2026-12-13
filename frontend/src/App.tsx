import { Navigate, Route, Routes } from "react-router";

import { Layout } from "./components/layout/Layout";
import { StorePage } from "./features/store/StorePage";
import { ProductPage } from "./features/product/ProductPage";
import { AuthLayout } from "./features/auth/AuthLayout";
import { LoginPage, RegisterPage } from "./features/auth/AuthForm";
import { RequireAuth } from "./features/auth/RequireAuth";
import { OrdersPage } from "./features/orders/OrdersPage";
import { OrderPage } from "./features/orders/OrderPage";
import { CartPage } from "./features/cart/CartPage";
import { CheckoutSuccessPage } from "./features/checkout/CheckoutSuccessPage";
import { CheckoutCancelPage } from "./features/checkout/CheckoutCancelPage";
import { NotFoundPage } from "./features/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* The block-based homepage arrives in a later phase; until then "/" opens the store. */}
        <Route index element={<Navigate to="/store" replace />} />
        <Route path="store" element={<StorePage />} />
        <Route path="product/:slug" element={<ProductPage />} />
        {/* Open to guests: the cart lives in the browser; checking out asks them to sign in. */}
        <Route path="cart" element={<CartPage />} />

        {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
        <Route element={<RequireAuth />}>
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/:id" element={<OrderPage />} />
          {/* Stripe's payment page sends the buyer back to one of these. */}
          <Route path="checkout/success" element={<CheckoutSuccessPage />} />
          <Route path="checkout/cancel" element={<CheckoutCancelPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Sign-in pages have their own minimal layout, like Eneba's. */}
      <Route element={<AuthLayout />}>
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
      </Route>
    </Routes>
  );
}
