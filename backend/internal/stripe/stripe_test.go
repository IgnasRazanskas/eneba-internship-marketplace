package stripe

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

const testWebhookSecret = "whsec_test_secret"

// signedHeader builds a Stripe-Signature header for payload, as Stripe would.
func signedHeader(payload []byte, secret string, at time.Time) string {
	t := fmt.Sprint(at.Unix())
	return "t=" + t + ",v1=" + hex.EncodeToString(sign(payload, t, secret))
}

func TestVerifyWebhook(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	payload := []byte(`{"id":"evt_1","type":"checkout.session.completed","data":{"object":{"id":"cs_test_1"}}}`)

	tests := []struct {
		name    string
		payload []byte
		header  string
		ok      bool
	}{
		{"valid", payload, signedHeader(payload, testWebhookSecret, now), true},
		{"valid among several signatures (secret rotation)", payload,
			signedHeader(payload, testWebhookSecret, now) + ",v1=" + strings.Repeat("ab", 32), true},
		{"signed with another secret", payload, signedHeader(payload, "whsec_other", now), false},
		{"payload changed after signing", []byte(strings.Replace(string(payload), "cs_test_1", "cs_test_2", 1)),
			signedHeader(payload, testWebhookSecret, now), false},
		{"too old (replayed)", payload, signedHeader(payload, testWebhookSecret, now.Add(-10*time.Minute)), false},
		{"missing header", payload, "", false},
		{"no v1 signature", payload, fmt.Sprintf("t=%d", now.Unix()), false},
		{"garbage", payload, "t=abc,v1=xyz", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			event, err := VerifyWebhook(tt.payload, tt.header, testWebhookSecret, now)
			if tt.ok {
				if err != nil {
					t.Fatalf("VerifyWebhook error = %v, want nil", err)
				}
				if event.Type != EventSessionCompleted || !strings.Contains(string(event.Data.Object), "cs_test_1") {
					t.Errorf("event = %+v, want the completed session", event)
				}
			} else if !errors.Is(err, ErrInvalidSignature) {
				t.Errorf("VerifyWebhook error = %v, want ErrInvalidSignature", err)
			}
		})
	}
}

// fakeStripe answers like the Stripe API and remembers the last request it got.
type fakeStripe struct {
	method, path, auth, idempotencyKey string
	form                               url.Values
	status                             int
	response                           string
}

func (f *fakeStripe) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	f.method, f.path = r.Method, r.URL.Path
	f.auth = r.Header.Get("Authorization")
	f.idempotencyKey = r.Header.Get("Idempotency-Key")
	f.form, _ = url.ParseQuery(string(body))
	w.WriteHeader(f.status)
	io.WriteString(w, f.response)
}

func newTestClient(t *testing.T, fake *fakeStripe) *Client {
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	return NewClientWithBaseURL("sk_test_123", server.URL)
}

func TestCreateCheckoutSession(t *testing.T) {
	fake := &fakeStripe{status: http.StatusOK, response: `{"id":"cs_test_1","url":"https://checkout.stripe.com/c/pay/cs_test_1","status":"open","payment_status":"unpaid"}`}
	client := newTestClient(t, fake)

	session, err := client.CreateCheckoutSession(context.Background(), NewCheckoutSession{
		OrderID:       42,
		CustomerEmail: "ann@example.com",
		Items: []LineItem{
			{Name: "Elden Ring", Description: "Steam · Global", UnitCents: 3999, Quantity: 2},
			{Name: "Steam Gift Card 20 EUR", UnitCents: 1999, Quantity: 1},
		},
		SuccessURL: "https://shop.example/checkout/success?session_id={CHECKOUT_SESSION_ID}",
		CancelURL:  "https://shop.example/checkout/cancel?order=42",
		ExpiresAt:  time.Unix(1_800_000_000, 0),
	})
	if err != nil {
		t.Fatal(err)
	}
	if session.ID != "cs_test_1" || session.URL == "" {
		t.Errorf("session = %+v", session)
	}

	if fake.method != http.MethodPost || fake.path != "/checkout/sessions" || fake.auth != "Bearer sk_test_123" {
		t.Errorf("request = %s %s auth %q", fake.method, fake.path, fake.auth)
	}
	want := map[string]string{
		"mode":                    "payment",
		"payment_method_types[0]": "card",
		"client_reference_id":     "42",
		"metadata[order_id]":      "42",
		"customer_email":          "ann@example.com",
		"expires_at":              "1800000000",
		// the placeholder must reach Stripe as-is, braces included
		"success_url":                                          "https://shop.example/checkout/success?session_id={CHECKOUT_SESSION_ID}",
		"line_items[0][quantity]":                              "2",
		"line_items[0][price_data][currency]":                  "eur",
		"line_items[0][price_data][unit_amount]":               "3999",
		"line_items[0][price_data][product_data][name]":        "Elden Ring",
		"line_items[1][price_data][unit_amount]":               "1999",
		"line_items[1][price_data][product_data][name]":        "Steam Gift Card 20 EUR",
		"line_items[0][price_data][product_data][description]": "Steam · Global",
	}
	for key, value := range want {
		if got := fake.form.Get(key); got != value {
			t.Errorf("form %s = %q, want %q", key, got, value)
		}
	}
	if _, set := fake.form["line_items[1][price_data][product_data][description]"]; set {
		t.Error("an empty description should not be sent")
	}
}

func TestRefundIsIdempotent(t *testing.T) {
	fake := &fakeStripe{status: http.StatusOK, response: `{"id":"re_1"}`}
	client := newTestClient(t, fake)

	if err := client.Refund(context.Background(), "pi_123", 42); err != nil {
		t.Fatal(err)
	}
	if fake.path != "/refunds" || fake.form.Get("payment_intent") != "pi_123" || fake.idempotencyKey != "refund-pi_123" {
		t.Errorf("request = %s form %v idempotency key %q", fake.path, fake.form, fake.idempotencyKey)
	}
}

func TestStripeErrorAnswer(t *testing.T) {
	fake := &fakeStripe{
		status:   http.StatusBadRequest,
		response: `{"error":{"code":"checkout_session_not_open","message":"Only open sessions can be expired."}}`,
	}
	client := newTestClient(t, fake)

	_, err := client.ExpireCheckoutSession(context.Background(), "cs_test_1")
	var stripeErr *Error
	if !errors.As(err, &stripeErr) {
		t.Fatalf("error = %v, want a *stripe.Error", err)
	}
	if stripeErr.HTTPStatus != http.StatusBadRequest || stripeErr.Code != "checkout_session_not_open" {
		t.Errorf("error = %+v", stripeErr)
	}
	if fake.path != "/checkout/sessions/cs_test_1/expire" {
		t.Errorf("path = %s", fake.path)
	}
	if strings.Contains(err.Error(), "sk_test_123") {
		t.Error("an error message must never contain the secret key")
	}
}
