package orders

// End-to-end tests of the payment flow through the real HTTP handlers and database, with a fake Stripe
// server standing in for api.stripe.com: checkout → pay → confirm (success page or webhook), cancel.

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"marketplace/internal/stripe"
)

const fakeWebhookSecret = "whsec_fake"

type fakeSession struct {
	stripe.CheckoutSession
	SuccessURL string
}

// fakeStripe implements the four Stripe endpoints the client uses, keeping sessions in memory.
type fakeStripe struct {
	mu       sync.Mutex
	sessions map[string]*fakeSession
	refunds  []string // payment intent ids
	nextID   int
}

func newFakeStripe(t *testing.T) (*fakeStripe, *stripe.Client) {
	f := &fakeStripe{sessions: map[string]*fakeSession{}}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /checkout/sessions", f.create)
	mux.HandleFunc("GET /checkout/sessions/{id}", f.get)
	mux.HandleFunc("POST /checkout/sessions/{id}/expire", f.expire)
	mux.HandleFunc("POST /refunds", f.refund)
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return f, stripe.NewClientWithBaseURL("sk_test_fake", server.URL)
}

func (f *fakeStripe) create(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	form, _ := url.ParseQuery(string(body))

	// The amount is computed from the line items, like Stripe does.
	var total int64
	for i := 0; form.Has(fmt.Sprintf("line_items[%d][quantity]", i)); i++ {
		qty, _ := strconv.ParseInt(form.Get(fmt.Sprintf("line_items[%d][quantity]", i)), 10, 64)
		unit, _ := strconv.ParseInt(form.Get(fmt.Sprintf("line_items[%d][price_data][unit_amount]", i)), 10, 64)
		total += qty * unit
	}

	f.mu.Lock()
	f.nextID++
	s := &fakeSession{
		CheckoutSession: stripe.CheckoutSession{
			ID:            fmt.Sprintf("cs_test_fake_%d_%d", time.Now().UnixNano(), f.nextID),
			Status:        "open",
			PaymentStatus: "unpaid",
			AmountTotal:   total,
			Currency:      form.Get("line_items[0][price_data][currency]"),
		},
		SuccessURL: form.Get("success_url"),
	}
	s.URL = "https://checkout.stripe.test/" + s.ID
	f.sessions[s.ID] = s
	f.mu.Unlock()

	f.write(w, s)
}

func (f *fakeStripe) get(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	s, ok := f.sessions[r.PathValue("id")]
	f.mu.Unlock()
	if !ok {
		http.Error(w, `{"error":{"code":"resource_missing","message":"No such session"}}`, http.StatusNotFound)
		return
	}
	f.write(w, s)
}

func (f *fakeStripe) expire(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	s, ok := f.sessions[r.PathValue("id")]
	open := ok && s.Status == "open"
	if open {
		s.Status = "expired"
		s.URL = ""
	}
	f.mu.Unlock()
	if !open {
		http.Error(w, `{"error":{"message":"Only open sessions can be expired."}}`, http.StatusBadRequest)
		return
	}
	f.write(w, s)
}

func (f *fakeStripe) refund(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	form, _ := url.ParseQuery(string(body))
	f.mu.Lock()
	f.refunds = append(f.refunds, form.Get("payment_intent"))
	f.mu.Unlock()
	io.WriteString(w, `{"id":"re_fake"}`)
}

func (f *fakeStripe) write(w http.ResponseWriter, s *fakeSession) {
	f.mu.Lock()
	defer f.mu.Unlock()
	json.NewEncoder(w).Encode(map[string]any{
		"id": s.ID, "url": s.URL, "status": s.Status, "payment_status": s.PaymentStatus,
		"amount_total": s.AmountTotal, "currency": s.Currency, "payment_intent": s.PaymentIntent,
	})
}

// pay is the buyer entering card 4242… on the payment page.
func (f *fakeStripe) pay(t *testing.T, sessionID string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	s, ok := f.sessions[sessionID]
	if !ok {
		t.Fatalf("no session %s", sessionID)
	}
	s.Status, s.PaymentStatus, s.PaymentIntent = "complete", "paid", "pi_"+sessionID
}

func (f *fakeStripe) session(sessionID string) fakeSession {
	f.mu.Lock()
	defer f.mu.Unlock()
	return *f.sessions[sessionID]
}

// sendJSON sends a JSON request as the given user and decodes the answer into out (if not nil).
func sendJSON(t *testing.T, mux *http.ServeMux, method, path string, cookie *http.Cookie, body string, out any) int {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if cookie != nil {
		r.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, r)
	if out != nil && rec.Code < 300 {
		if err := json.NewDecoder(rec.Body).Decode(out); err != nil {
			t.Fatalf("%s %s: decode: %v", method, path, err)
		}
	}
	return rec.Code
}

// checkout runs POST /api/checkout and returns the order id and the Stripe session id from its payment page URL.
func checkout(t *testing.T, mux *http.ServeMux, cookie *http.Cookie, offerID int64, quantity int) (int64, string) {
	t.Helper()
	var res checkoutResponse
	body := fmt.Sprintf(`{"items":[{"offerId":%d,"quantity":%d}]}`, offerID, quantity)
	if code := sendJSON(t, mux, http.MethodPost, "/api/checkout", cookie, body, &res); code != http.StatusCreated {
		t.Fatalf("checkout: status %d, want 201", code)
	}
	return res.OrderID, strings.TrimPrefix(res.CheckoutURL, "https://checkout.stripe.test/")
}

func getOrder(t *testing.T, mux *http.ServeMux, cookie *http.Cookie, orderID int64) Order {
	t.Helper()
	var order Order
	if code := sendJSON(t, mux, http.MethodGet, fmt.Sprintf("/api/orders/%d", orderID), cookie, "", &order); code != http.StatusOK {
		t.Fatalf("get order: status %d", code)
	}
	return order
}

func soldKeys(order Order) int {
	n := 0
	for _, item := range order.Items {
		n += len(item.Keys)
	}
	return n
}

func TestPaymentConfirmedBySuccessPage(t *testing.T) {
	fake, client := newFakeStripe(t)
	mux := testServerWithStripe(t, client, fakeWebhookSecret)
	_, cookie := registerUser(t, mux)
	offer := newOffer(t, 1250, 3)

	orderID, sessionID := checkout(t, mux, cookie, offer, 2)

	s := fake.session(sessionID)
	if s.AmountTotal != 2500 || s.Currency != "eur" {
		t.Errorf("Stripe was asked for %d %s, want 2500 eur", s.AmountTotal, s.Currency)
	}
	if s.SuccessURL != "http://shop.test/checkout/success?session_id={CHECKOUT_SESSION_ID}" {
		t.Errorf("success_url = %s", s.SuccessURL)
	}

	// Back from Stripe before paying (e.g. a forged link): nothing is delivered.
	var res orderStatusResponse
	sendJSON(t, mux, http.MethodPost, "/api/checkout/confirm", cookie, `{"sessionId":"`+sessionID+`"}`, &res)
	if res.Status != StatusPending {
		t.Fatalf("confirm before paying: %s, want pending", res.Status)
	}

	fake.pay(t, sessionID)
	for i := 0; i < 2; i++ { // the second call must change nothing
		code := sendJSON(t, mux, http.MethodPost, "/api/checkout/confirm", cookie, `{"sessionId":"`+sessionID+`"}`, &res)
		if code != http.StatusOK || res.Status != StatusPaid || res.OrderID != orderID {
			t.Fatalf("confirm #%d: %d %+v, want 200 paid", i+1, code, res)
		}
	}

	order := getOrder(t, mux, cookie, orderID)
	if order.Status.Value != StatusPaid || soldKeys(order) != 2 {
		t.Errorf("order = %s with %d keys, want paid with 2", order.Status.Value, soldKeys(order))
	}

	// Someone else can't confirm (or learn about) this session.
	_, other := registerUser(t, mux)
	if code := sendJSON(t, mux, http.MethodPost, "/api/checkout/confirm", other, `{"sessionId":"`+sessionID+`"}`, nil); code != http.StatusNotFound {
		t.Errorf("confirm by another user: %d, want 404", code)
	}
}

// signedWebhook builds a webhook request for a session the way Stripe sends it.
func signedWebhook(eventType string, s fakeSession, secret string) *http.Request {
	payload, _ := json.Marshal(map[string]any{
		"id":   "evt_fake",
		"type": eventType,
		"data": map[string]any{"object": map[string]any{
			"id": s.ID, "status": s.Status, "payment_status": s.PaymentStatus,
			"amount_total": s.AmountTotal, "currency": s.Currency, "payment_intent": s.PaymentIntent,
		}},
	})
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(timestamp + "." + string(payload)))

	r := httptest.NewRequest(http.MethodPost, "/api/webhooks/stripe", strings.NewReader(string(payload)))
	r.Header.Set("Stripe-Signature", "t="+timestamp+",v1="+hex.EncodeToString(mac.Sum(nil)))
	return r
}

func TestPaymentConfirmedByWebhook(t *testing.T) {
	fake, client := newFakeStripe(t)
	mux := testServerWithStripe(t, client, fakeWebhookSecret)
	_, cookie := registerUser(t, mux)
	offer := newOffer(t, 999, 1)

	orderID, sessionID := checkout(t, mux, cookie, offer, 1)
	fake.pay(t, sessionID)

	// A forged webhook (wrong secret) is refused and changes nothing.
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, signedWebhook(stripe.EventSessionCompleted, fake.session(sessionID), "whsec_wrong"))
	if rec.Code != http.StatusBadRequest || orderStatus(t, orderID) != StatusPending {
		t.Fatalf("forged webhook: %d, order %s; want 400 and still pending", rec.Code, orderStatus(t, orderID))
	}

	// Stripe may deliver the same event more than once.
	for i := 0; i < 2; i++ {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, signedWebhook(stripe.EventSessionCompleted, fake.session(sessionID), fakeWebhookSecret))
		if rec.Code != http.StatusOK {
			t.Fatalf("webhook #%d: %d %s", i+1, rec.Code, rec.Body)
		}
	}
	if got := keyStatuses(t, offer); orderStatus(t, orderID) != StatusPaid || got["sold"] != 1 {
		t.Errorf("order %s, keys %v; want paid with 1 sold key", orderStatus(t, orderID), got)
	}
}

func TestCancelledPaymentReleasesKeys(t *testing.T) {
	fake, client := newFakeStripe(t)
	mux := testServerWithStripe(t, client, fakeWebhookSecret)
	_, cookie := registerUser(t, mux)
	offer := newOffer(t, 500, 2)

	orderID, sessionID := checkout(t, mux, cookie, offer, 2)
	if got := sellable(t, offer); got != 0 {
		t.Fatalf("sellable during checkout = %d, want 0", got)
	}

	var res orderStatusResponse
	code := sendJSON(t, mux, http.MethodPost, fmt.Sprintf("/api/orders/%d/cancel", orderID), cookie, "", &res)
	if code != http.StatusOK || res.Status != StatusCancelled {
		t.Fatalf("cancel: %d %+v, want 200 cancelled", code, res)
	}
	if fake.session(sessionID).Status != "expired" {
		t.Error("the Stripe payment page should be closed so it can't be paid any more")
	}
	if got := sellable(t, offer); got != 2 {
		t.Errorf("sellable after cancel = %d, want 2", got)
	}
}

func TestExpiredPaymentPageReleasesKeys(t *testing.T) {
	fake, client := newFakeStripe(t)
	mux := testServerWithStripe(t, client, fakeWebhookSecret)
	_, cookie := registerUser(t, mux)
	offer := newOffer(t, 500, 1)

	orderID, sessionID := checkout(t, mux, cookie, offer, 1)
	expired := fake.session(sessionID)
	expired.Status = "expired"

	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, signedWebhook(stripe.EventSessionExpired, expired, fakeWebhookSecret))
	if rec.Code != http.StatusOK || orderStatus(t, orderID) != StatusCancelled || sellable(t, offer) != 1 {
		t.Errorf("after expiry webhook: %d, order %s, sellable %d; want 200, cancelled, 1",
			rec.Code, orderStatus(t, orderID), sellable(t, offer))
	}
}

// Pressing Back on the payment page and checking out again must not be blocked by one's own reservation.
func TestNewCheckoutClosesTheBuyersPreviousOne(t *testing.T) {
	fake, client := newFakeStripe(t)
	mux := testServerWithStripe(t, client, fakeWebhookSecret)
	_, cookie := registerUser(t, mux)
	offer := newOffer(t, 500, 1) // the last key

	firstOrder, firstSession := checkout(t, mux, cookie, offer, 1)
	secondOrder, _ := checkout(t, mux, cookie, offer, 1) // would be out of stock if the first still held the key

	if orderStatus(t, firstOrder) != StatusCancelled || fake.session(firstSession).Status != "expired" {
		t.Errorf("first order %s, its session %s; want cancelled and expired",
			orderStatus(t, firstOrder), fake.session(firstSession).Status)
	}
	if orderStatus(t, secondOrder) != StatusPending {
		t.Errorf("second order %s, want pending", orderStatus(t, secondOrder))
	}
}

// A payment that arrives after its reservation expired and the last key was sold to someone else is refunded.
func TestLatePaymentForSoldOutKeysIsRefunded(t *testing.T) {
	fake, client := newFakeStripe(t)
	mux := testServerWithStripe(t, client, fakeWebhookSecret)
	_, cookie := registerUser(t, mux)
	offer := newOffer(t, 500, 1)

	orderID, sessionID := checkout(t, mux, cookie, offer, 1)
	expireReservation(t, orderID)
	mustCheckout(t, testRepo(t), newUser(t), offer, 1) // someone else gets the key
	fake.pay(t, sessionID)

	var res orderStatusResponse
	sendJSON(t, mux, http.MethodPost, "/api/checkout/confirm", cookie, `{"sessionId":"`+sessionID+`"}`, &res)
	if res.Status != StatusFailed {
		t.Fatalf("confirm: %s, want failed", res.Status)
	}
	if len(fake.refunds) != 1 || fake.refunds[0] != "pi_"+sessionID {
		t.Errorf("refunds = %v, want one for pi_%s", fake.refunds, sessionID)
	}
}
