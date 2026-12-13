package orders

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"marketplace/internal/auth"
	"marketplace/internal/httpx"
	"marketplace/internal/stripe"
)

// Handler exposes carts, checkout and orders over HTTP.
type Handler struct {
	repo          *Repo
	sessions      *auth.Sessions
	stripe        *stripe.Client // nil when no Stripe key is configured (local development): checkout is off
	webhookSecret string         // "" = the webhook endpoint is off
	siteURL       string         // where Stripe sends the buyer back, e.g. https://example.vercel.app
}

func NewHandler(repo *Repo, sessions *auth.Sessions, payments *stripe.Client, webhookSecret, siteURL string) *Handler {
	return &Handler{repo: repo, sessions: sessions, stripe: payments, webhookSecret: webhookSecret, siteURL: siteURL}
}

// Register adds the routes to mux. Everything except pricing a cart and the Stripe webhook needs a signed-in user.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/cart/quote", h.quote)
	mux.HandleFunc("POST /api/checkout", h.sessions.RequireUser(h.checkout))
	mux.HandleFunc("POST /api/checkout/confirm", h.sessions.RequireUser(h.confirm))
	mux.HandleFunc("GET /api/orders", h.sessions.RequireUser(h.list))
	mux.HandleFunc("GET /api/orders/{id}", h.sessions.RequireUser(h.get))
	mux.HandleFunc("POST /api/orders/{id}/cancel", h.sessions.RequireUser(h.cancel))
	mux.HandleFunc("POST /api/webhooks/stripe", h.stripeWebhook) // payment.go
}

type cartRequest struct {
	Items []CartItem `json:"items"`
}

// POST /api/cart/quote {"items": [{"offerId", "quantity"}]} → 200 Quote.
// Prices the cart for the cart page. Works for guests: the cart lives in the browser until checkout.
func (h *Handler) quote(w http.ResponseWriter, r *http.Request) {
	var req cartRequest
	if !httpx.ReadJSON(w, r, &req) {
		return
	}
	if len(req.Items) == 0 {
		httpx.WriteJSON(w, http.StatusOK, Quote{Lines: []CartLine{}, UnavailableOfferIDs: []int64{}})
		return
	}
	items, err := normalizeCart(req.Items)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	quote, err := h.repo.Quote(r.Context(), items)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, quote)
}

type checkoutResponse struct {
	OrderID     int64  `json:"orderId"`
	CheckoutURL string `json:"checkoutUrl"` // Stripe's payment page; the browser goes there next
}

// POST /api/checkout {"items": [...]} → 201 {"orderId", "checkoutUrl"}.
// 409 when an item is out of stock: nothing is reserved and nothing is charged.
func (h *Handler) checkout(w http.ResponseWriter, r *http.Request) {
	if h.stripe == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "Payments are not set up on this server.")
		return
	}
	var req cartRequest
	if !httpx.ReadJSON(w, r, &req) {
		return
	}
	items, err := normalizeCart(req.Items)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	userID := auth.UserID(r.Context())

	// Once keys are reserved, finish the job even if the buyer closes the tab mid-request:
	// WithoutCancel keeps the request's values but drops its cancellation.
	ctx := context.WithoutCancel(r.Context())

	h.closeOpenCheckouts(ctx, userID)

	order, err := h.repo.CreatePendingOrder(ctx, userID, items)
	var outOfStock *OutOfStockError
	switch {
	case errors.As(err, &outOfStock):
		httpx.WriteError(w, http.StatusConflict, outOfStock.Error())
		return
	case errors.Is(err, ErrUnknownOffer):
		httpx.WriteError(w, http.StatusConflict, "An item in your cart is no longer sold. Remove it and try again.")
		return
	case err != nil:
		httpx.InternalError(w, r, err)
		return
	}

	checkoutURL, err := h.startPayment(ctx, userID, order)
	if err != nil {
		slog.Error("start payment", "order", order.ID, "err", err)
		// Without a payment page the order can never be paid: give its keys back right away.
		if _, err := h.repo.ReleaseOrder(ctx, order.ID, StatusFailed); err != nil {
			slog.Error("release order after failed payment start", "order", order.ID, "err", err)
		}
		httpx.WriteError(w, http.StatusBadGateway, "We couldn't start the payment. Please try again.")
		return
	}

	httpx.WriteJSON(w, http.StatusCreated, checkoutResponse{OrderID: order.ID, CheckoutURL: checkoutURL})
}

type confirmRequest struct {
	SessionID string `json:"sessionId"`
}

type orderStatusResponse struct {
	OrderID int64  `json:"orderId"`
	Status  string `json:"status"` // pending, paid, cancelled or failed
}

// POST /api/checkout/confirm {"sessionId"} → 200 {"orderId", "status"}.
// The success page calls this when Stripe sends the buyer back. The session id comes from the URL, so it
// proves nothing by itself: the server asks Stripe for the session's real state and acts on that.
func (h *Handler) confirm(w http.ResponseWriter, r *http.Request) {
	if h.stripe == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "Payments are not set up on this server.")
		return
	}
	var req confirmRequest
	if !httpx.ReadJSON(w, r, &req) {
		return
	}
	if req.SessionID == "" {
		httpx.WriteError(w, http.StatusBadRequest, "sessionId is required")
		return
	}

	ref, err := h.repo.orderRefBySession(r.Context(), req.SessionID)
	if errors.Is(err, ErrNotFound) || (err == nil && ref.UserID != auth.UserID(r.Context())) {
		httpx.WriteError(w, http.StatusNotFound, "order not found")
		return
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}

	session, err := h.stripe.GetCheckoutSession(r.Context(), ref.SessionID)
	if err != nil {
		slog.Error("read checkout session", "order", ref.ID, "err", err)
		httpx.WriteError(w, http.StatusBadGateway, "We couldn't reach the payment provider. Try again in a moment.")
		return
	}
	status, err := h.applySession(r.Context(), ref, session)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, orderStatusResponse{OrderID: ref.ID, Status: status})
}

// POST /api/orders/{id}/cancel → 200 {"orderId", "status"}.
// The payment page's "back" link lands on /checkout/cancel, which calls this. Paid orders stay paid.
func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	ref, ok := h.ownOrder(w, r)
	if !ok {
		return
	}
	status, err := h.cancelOrder(r.Context(), ref)
	if err != nil {
		slog.Error("cancel order", "order", ref.ID, "err", err)
		httpx.WriteError(w, http.StatusBadGateway, "We couldn't cancel the payment. Try again in a moment.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, orderStatusResponse{OrderID: ref.ID, Status: status})
}

type listResponse struct {
	Items []Order `json:"items"`
}

// GET /api/orders → 200 {"items": [Order]}, newest first, without keys.
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserID(r.Context())
	h.syncPendingOrders(r.Context(), userID)

	orders, err := h.repo.ListOrders(r.Context(), userID)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, listResponse{Items: orders})
}

// GET /api/orders/{id} → 200 Order with its keys. 404 for an order of another user.
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	ref, ok := h.ownOrder(w, r)
	if !ok {
		return
	}
	h.syncOrder(r.Context(), ref)

	order, err := h.repo.OrderForUser(r.Context(), ref.ID, ref.UserID)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, order)
}

// ownOrder reads {id} from the path and finds that order among the signed-in user's own orders.
// Someone else's order gets the same 404 as one that doesn't exist. On failure it has already responded.
func (h *Handler) ownOrder(w http.ResponseWriter, r *http.Request) (orderRef, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "order not found")
		return orderRef{}, false
	}

	ref, err := h.repo.orderRefForUser(r.Context(), id, auth.UserID(r.Context()))
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "order not found")
		return orderRef{}, false
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return orderRef{}, false
	}
	return ref, true
}
