package orders

// The Stripe side of checkout. Every path that learns something about a payment (the webhook, the
// buyer's return to the success page, the cancel link, opening an order page) ends in applySession,
// so exactly one function decides what a payment state means for an order.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"marketplace/internal/httpx"
	"marketplace/internal/stripe"
)

// startPayment creates the Stripe payment page for a pending order and returns its URL.
// Amounts come from the order, which the server priced; the browser never sends a price.
func (h *Handler) startPayment(ctx context.Context, userID int64, order PendingOrder) (string, error) {
	email, err := h.repo.userEmail(ctx, userID)
	if err != nil {
		return "", err
	}

	items := make([]stripe.LineItem, 0, len(order.Lines))
	for _, line := range order.Lines {
		items = append(items, stripe.LineItem{
			Name:        line.ProductName,
			Description: fmt.Sprintf("%s · %s · sold by %s", line.Platform, line.Region, line.SellerName),
			UnitCents:   line.UnitPriceCents,
			Quantity:    line.Quantity,
		})
	}

	session, err := h.stripe.CreateCheckoutSession(ctx, stripe.NewCheckoutSession{
		OrderID:       order.ID,
		CustomerEmail: email,
		Items:         items,
		SuccessURL:    h.siteURL + "/checkout/success?session_id={CHECKOUT_SESSION_ID}",
		CancelURL:     fmt.Sprintf("%s/checkout/cancel?order=%d", h.siteURL, order.ID),
		ExpiresAt:     time.Now().Add(paymentWindow),
	})
	if err != nil {
		return "", fmt.Errorf("create checkout session: %w", err)
	}

	if err := h.repo.setCheckoutSession(ctx, order.ID, session.ID, session.URL); err != nil {
		// A payment we couldn't link to its order must not happen, so close the page before anyone pays.
		if _, expireErr := h.stripe.ExpireCheckoutSession(ctx, session.ID); expireErr != nil {
			slog.Error("expire unsaved checkout session", "order", order.ID, "err", expireErr)
		}
		return "", err
	}
	return session.URL, nil
}

// applySession brings an order in line with the state of its Stripe Checkout session and returns
// the order's status afterwards. Safe to call any number of times for the same session.
func (h *Handler) applySession(ctx context.Context, ref orderRef, s stripe.CheckoutSession) (string, error) {
	switch {
	case s.PaymentStatus == stripe.PaymentPaid:
		// The session was made from this order, so these always match. If they ever didn't, something
		// is badly wrong, and handing out keys would be the wrong reaction.
		if s.AmountTotal != ref.TotalCents || !strings.EqualFold(s.Currency, "eur") {
			return "", fmt.Errorf("session %s charged %d %s, but order %d totals %d eur",
				s.ID, s.AmountTotal, s.Currency, ref.ID, ref.TotalCents)
		}
		status, err := h.repo.FinalizeOrder(ctx, ref.ID)
		if err != nil {
			return "", err
		}
		if status == StatusFailed {
			// Paid, but the keys sold out before the payment was confirmed: give the money back.
			h.refund(ctx, ref.ID, s.PaymentIntent)
		}
		return status, nil

	case s.Status == stripe.SessionExpired:
		// The page closed without payment (timed out, or cancelled by us): free the keys.
		return h.repo.ReleaseOrder(ctx, ref.ID, StatusCancelled)

	default:
		return ref.Status, nil // the page is still open: the buyer hasn't paid yet
	}
}

// refund returns a payment in full. Stripe's idempotency key makes a repeated refund harmless,
// so a retried webhook can't refund twice.
func (h *Handler) refund(ctx context.Context, orderID int64, paymentIntentID string) {
	if paymentIntentID == "" {
		slog.Error("paid order needs a refund but the session has no payment id", "order", orderID)
		return
	}
	if err := h.stripe.Refund(ctx, paymentIntentID, orderID); err != nil {
		slog.Error("refund failed: refund it in the Stripe dashboard", "order", orderID, "err", err)
		return
	}
	slog.Info("refunded an order whose keys sold out before its payment was confirmed", "order", orderID)
}

// cancelOrder stops an unpaid checkout. Stripe is told to close the payment page first, so the buyer
// can no longer pay; only then are the keys released. If Stripe won't close it because it is no longer
// open, the session's real state decides: if the buyer paid in the meantime, the order is delivered.
func (h *Handler) cancelOrder(ctx context.Context, ref orderRef) (string, error) {
	if ref.Status != StatusPending {
		return ref.Status, nil
	}
	if ref.SessionID == "" || h.stripe == nil {
		return h.repo.ReleaseOrder(ctx, ref.ID, StatusCancelled) // no payment page exists to be paid
	}

	session, err := h.stripe.ExpireCheckoutSession(ctx, ref.SessionID)
	if err != nil {
		session, err = h.stripe.GetCheckoutSession(ctx, ref.SessionID)
		if err != nil {
			return "", err
		}
	}
	return h.applySession(ctx, ref, session)
}

// closeOpenCheckouts cancels the buyer's earlier unpaid checkouts before a new one starts. Otherwise
// keys reserved a minute ago (say the buyer pressed Back on the payment page) would block a new
// checkout of the same keys until that reservation expired. One open checkout per buyer.
func (h *Handler) closeOpenCheckouts(ctx context.Context, userID int64) {
	refs, err := h.repo.pendingOrdersWithSession(ctx, userID)
	if err != nil {
		slog.Error("list open checkouts", "user", userID, "err", err)
		return
	}
	for _, ref := range refs {
		if _, err := h.cancelOrder(ctx, ref); err != nil {
			slog.Warn("close earlier checkout", "order", ref.ID, "err", err)
		}
	}
}

// syncOrder refreshes a pending order from Stripe. Webhooks normally do this, but they can be late,
// and local development has none: an expired payment page releases its keys, a completed payment is
// delivered. Errors are only logged: the order page still shows what the database knows.
func (h *Handler) syncOrder(ctx context.Context, ref orderRef) {
	if h.stripe == nil || ref.Status != StatusPending || ref.SessionID == "" {
		return
	}
	session, err := h.stripe.GetCheckoutSession(ctx, ref.SessionID)
	if err != nil {
		slog.Warn("refresh order from Stripe", "order", ref.ID, "err", err)
		return
	}
	if _, err := h.applySession(ctx, ref, session); err != nil {
		slog.Error("apply checkout session", "order", ref.ID, "err", err)
	}
}

// syncPendingOrders runs syncOrder for each of the user's orders that waits for payment (usually none).
func (h *Handler) syncPendingOrders(ctx context.Context, userID int64) {
	if h.stripe == nil {
		return
	}
	refs, err := h.repo.pendingOrdersWithSession(ctx, userID)
	if err != nil {
		slog.Error("list pending orders", "user", userID, "err", err)
		return
	}
	for _, ref := range refs {
		h.syncOrder(ctx, ref)
	}
}

// maxWebhookBytes caps webhook bodies. A Checkout Session event is a few kilobytes.
const maxWebhookBytes = 1 << 20

// POST /api/webhooks/stripe: Stripe calls this when a payment page is completed or expires.
// No session cookie here: the signature proves the request comes from Stripe. A 2xx answer tells
// Stripe the event is handled; anything else makes it retry later (for up to three days).
func (h *Handler) stripeWebhook(w http.ResponseWriter, r *http.Request) {
	if h.stripe == nil || h.webhookSecret == "" {
		httpx.WriteError(w, http.StatusServiceUnavailable, "webhook not configured")
		return
	}

	payload, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWebhookBytes))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "could not read body")
		return
	}
	// Verified against the raw bytes: re-encoding the JSON first would change them and break the signature.
	event, err := stripe.VerifyWebhook(payload, r.Header.Get("Stripe-Signature"), h.webhookSecret, time.Now())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid signature")
		return
	}

	if event.Type != stripe.EventSessionCompleted && event.Type != stripe.EventSessionExpired {
		httpx.WriteJSON(w, http.StatusOK, map[string]bool{"received": true}) // not an event we act on
		return
	}

	var session stripe.CheckoutSession
	if err := json.Unmarshal(event.Data.Object, &session); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "event has no checkout session")
		return
	}

	ref, err := h.repo.orderRefBySession(r.Context(), session.ID)
	if errors.Is(err, ErrNotFound) {
		// Not one of this server's orders. The local and the deployed app share one Stripe test
		// account, so the deployed webhook also hears about sessions created locally.
		httpx.WriteJSON(w, http.StatusOK, map[string]bool{"received": true})
		return
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}

	if _, err := h.applySession(r.Context(), ref, session); err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	slog.Info("stripe webhook handled", "event", event.ID, "type", event.Type, "order", ref.ID)
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"received": true})
}
