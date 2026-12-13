// Package stripe is a small client for the few Stripe API calls checkout needs: create a Checkout
// Session (Stripe's hosted payment page), read one back, expire one, and refund a payment. It also
// checks webhook signatures (webhook.go).
//
// It calls Stripe's REST API directly with net/http instead of using the official SDK: these four calls
// are short enough to read in full, and the webhook check doesn't depend on the SDK's pinned API version.
//
// Stripe's API takes form-encoded bodies (nested fields as line_items[0][quantity]=2) and answers JSON.
package stripe

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const apiURL = "https://api.stripe.com/v1"

// Client calls the Stripe API with one secret key. It is safe for concurrent use.
type Client struct {
	secretKey string
	baseURL   string // apiURL, or a local fake server in tests
	http      *http.Client
}

func NewClient(secretKey string) *Client {
	return NewClientWithBaseURL(secretKey, apiURL)
}

// NewClientWithBaseURL talks to another server instead of api.stripe.com: tests use it with a fake Stripe.
func NewClientWithBaseURL(secretKey, baseURL string) *Client {
	return &Client{
		secretKey: secretKey,
		baseURL:   baseURL,
		// Without a timeout a hung connection would hold the buyer's request forever.
		http: &http.Client{Timeout: 20 * time.Second},
	}
}

// CheckoutSession is the part of Stripe's Checkout Session object this app reads.
type CheckoutSession struct {
	ID            string `json:"id"`
	URL           string `json:"url"`            // the hosted payment page; empty once the session is no longer open
	Status        string `json:"status"`         // "open", "complete" or "expired"
	PaymentStatus string `json:"payment_status"` // "paid" once the money is captured, otherwise "unpaid"
	AmountTotal   int64  `json:"amount_total"`   // cents
	Currency      string `json:"currency"`       // "eur"
	PaymentIntent string `json:"payment_intent"` // the payment's id, needed for a refund; empty until paid
}

// Session states this app acts on.
const (
	SessionExpired = "expired"
	PaymentPaid    = "paid"
)

// LineItem is one row on the payment page.
type LineItem struct {
	Name        string
	Description string
	UnitCents   int64
	Quantity    int
}

// NewCheckoutSession describes the payment page to create for one order.
type NewCheckoutSession struct {
	OrderID       int64
	CustomerEmail string // pre-fills the email field on the payment page
	Items         []LineItem
	SuccessURL    string // may contain {CHECKOUT_SESSION_ID}, which Stripe replaces with the session id
	CancelURL     string
	ExpiresAt     time.Time // Stripe allows 30 minutes to 24 hours from now
}

// CreateCheckoutSession creates a payment page in euros, paid by card.
//
// No idempotency key here: order ids are only unique within one database, and the local and the deployed
// database share one Stripe test account, so "order 900" exists in both. Each order calls this once.
func (c *Client) CreateCheckoutSession(ctx context.Context, p NewCheckoutSession) (CheckoutSession, error) {
	orderID := strconv.FormatInt(p.OrderID, 10)

	form := url.Values{}
	form.Set("mode", "payment")
	form.Set("payment_method_types[0]", "card") // cards confirm instantly; no delayed payment methods to track
	form.Set("success_url", p.SuccessURL)
	form.Set("cancel_url", p.CancelURL)
	form.Set("client_reference_id", orderID) // shows the order number in the Stripe dashboard
	form.Set("metadata[order_id]", orderID)
	form.Set("expires_at", strconv.FormatInt(p.ExpiresAt.Unix(), 10))
	if p.CustomerEmail != "" {
		form.Set("customer_email", p.CustomerEmail)
	}
	for i, item := range p.Items {
		prefix := fmt.Sprintf("line_items[%d]", i)
		form.Set(prefix+"[quantity]", strconv.Itoa(item.Quantity))
		form.Set(prefix+"[price_data][currency]", "eur")
		form.Set(prefix+"[price_data][unit_amount]", strconv.FormatInt(item.UnitCents, 10))
		form.Set(prefix+"[price_data][product_data][name]", item.Name)
		if item.Description != "" {
			form.Set(prefix+"[price_data][product_data][description]", item.Description)
		}
	}

	var s CheckoutSession
	err := c.call(ctx, http.MethodPost, "/checkout/sessions", form, "", &s)
	return s, err
}

// GetCheckoutSession reads a session's current state from Stripe.
func (c *Client) GetCheckoutSession(ctx context.Context, id string) (CheckoutSession, error) {
	var s CheckoutSession
	err := c.call(ctx, http.MethodGet, "/checkout/sessions/"+url.PathEscape(id), nil, "", &s)
	return s, err
}

// ExpireCheckoutSession closes an open payment page so it can no longer be paid.
// Stripe answers with an error if the session isn't open any more (already paid or expired).
func (c *Client) ExpireCheckoutSession(ctx context.Context, id string) (CheckoutSession, error) {
	var s CheckoutSession
	err := c.call(ctx, http.MethodPost, "/checkout/sessions/"+url.PathEscape(id)+"/expire", url.Values{}, "", &s)
	return s, err
}

// Refund gives back the full amount of a payment. The idempotency key (the payment's own id, unique
// across all of Stripe) makes a repeated call return the first refund instead of trying again.
func (c *Client) Refund(ctx context.Context, paymentIntentID string, orderID int64) error {
	form := url.Values{}
	form.Set("payment_intent", paymentIntentID)
	form.Set("metadata[order_id]", strconv.FormatInt(orderID, 10))
	var refund struct {
		ID string `json:"id"`
	}
	return c.call(ctx, http.MethodPost, "/refunds", form, "refund-"+paymentIntentID, &refund)
}

// Error is an error answer from the Stripe API.
type Error struct {
	HTTPStatus int
	Code       string // e.g. "resource_missing"; often empty
	Message    string // Stripe's explanation, meant for developers (never contains the secret key)
}

func (e *Error) Error() string {
	return fmt.Sprintf("stripe: %d %s: %s", e.HTTPStatus, e.Code, e.Message)
}

// call sends one API request and decodes the JSON answer into out.
// form == nil means no body (GET). idempotencyKey, if set, makes Stripe answer a repeated request
// with the first one's result instead of doing the work again.
func (c *Client) call(ctx context.Context, method, path string, form url.Values, idempotencyKey string, out any) error {
	var body io.Reader
	if form != nil {
		body = strings.NewReader(form.Encode())
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
	if err != nil {
		return fmt.Errorf("stripe: build request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+c.secretKey)
	if form != nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	if idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", idempotencyKey)
	}

	res, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("stripe: %s %s: %w", method, path, err)
	}
	defer res.Body.Close()

	data, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("stripe: read response: %w", err)
	}

	if res.StatusCode >= 300 {
		var answer struct {
			Error struct {
				Code    string `json:"code"`
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(data, &answer) // best effort: the status code alone is still a useful error
		return &Error{HTTPStatus: res.StatusCode, Code: answer.Error.Code, Message: answer.Error.Message}
	}

	if err := json.Unmarshal(data, out); err != nil {
		return fmt.Errorf("stripe: decode %s %s: %w", method, path, err)
	}
	return nil
}
