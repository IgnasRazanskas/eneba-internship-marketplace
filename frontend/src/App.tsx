import { Route, Routes } from "react-router";

import { Layout, PageContainer } from "./components/layout/Layout";
import { HomePage } from "./features/home/HomePage";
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
import { CheckoutLayout } from "./features/checkout/CheckoutLayout";
import { NotFoundPage } from "./features/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* Full width: the homepage draws its own edge-to-edge section bands. */}
        <Route index element={<HomePage />} />

        <Route element={<PageContainer />}>
          <Route path="store" element={<StorePage />} />
          <Route path="product/:slug" element={<ProductPage />} />

          {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
          <Route element={<RequireAuth />}>
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:id" element={<OrderPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      {/* The checkout has its own look, like Eneba's: a header with only the logo and the steps. */}
      <Route element={<CheckoutLayout />}>
        {/* Open to guests: the cart lives in the browser; checking out asks them to sign in. */}
        <Route path="cart" element={<CartPage />} />
        {/* Stripe's payment page sends the buyer back to one of these. */}
        <Route element={<RequireAuth />}>
          <Route path="checkout/success" element={<CheckoutSuccessPage />} />
          <Route path="checkout/cancel" element={<CheckoutCancelPage />} />
        </Route>
      </Route>

      {/* Sign-in pages have their own minimal layout, like Eneba's. */}
      <Route element={<AuthLayout />}>
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
      </Route>
    </Routes>
  );
}
