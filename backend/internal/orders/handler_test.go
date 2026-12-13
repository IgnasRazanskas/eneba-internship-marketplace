package orders

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"marketplace/internal/auth"
	"marketplace/internal/stripe"
)

// testServer wires the auth and order routes the way main.go does, without Stripe.
func testServer(t *testing.T) *http.ServeMux {
	return testServerWithStripe(t, nil, "")
}

func testServerWithStripe(t *testing.T, payments *stripe.Client, webhookSecret string) *http.ServeMux {
	repo := testRepo(t)
	sessions := auth.NewSessions("test-secret-that-is-at-least-32-bytes", false)
	mux := http.NewServeMux()
	auth.NewHandler(auth.NewRepo(testPool), sessions).Register(mux)
	NewHandler(repo, sessions, payments, webhookSecret, "http://shop.test").Register(mux)
	return mux
}

// registerUser creates an account through the API and returns its id and session cookie.
func registerUser(t *testing.T, mux *http.ServeMux) (int64, *http.Cookie) {
	t.Helper()
	body := fmt.Sprintf(`{"email":"user%d@test.example","password":"correct horse"}`, fixtureSeq.Add(1))
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/auth/register", strings.NewReader(body)))
	if rec.Code != http.StatusCreated {
		t.Fatalf("register: %d %s", rec.Code, rec.Body)
	}
	var res struct {
		User struct{ ID int64 } `json:"user"`
	}
	json.NewDecoder(rec.Body).Decode(&res)
	return res.User.ID, rec.Result().Cookies()[0]
}

func send(mux *http.ServeMux, method, path string, cookie *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, nil)
	if cookie != nil {
		r.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, r)
	return rec
}

func TestOrdersArePrivate(t *testing.T) {
	mux := testServer(t)
	repo := testRepo(t)

	owner, ownerCookie := registerUser(t, mux)
	_, otherCookie := registerUser(t, mux)

	order := mustCheckout(t, repo, owner, newOffer(t, 1000, 1), 1)
	if _, err := repo.FinalizeOrder(context.Background(), order.ID); err != nil {
		t.Fatal(err)
	}
	orderPath := fmt.Sprintf("/api/orders/%d", order.ID)

	t.Run("the owner sees the order and its key", func(t *testing.T) {
		rec := send(mux, http.MethodGet, orderPath, ownerCookie)
		if rec.Code != http.StatusOK {
			t.Fatalf("status %d, want 200", rec.Code)
		}
		var got Order
		json.NewDecoder(rec.Body).Decode(&got)
		if got.Status.Value != StatusPaid || len(got.Items) != 1 || len(got.Items[0].Keys) != 1 {
			t.Errorf("order = %+v, want paid with one key", got)
		}
	})

	t.Run("another user gets 404, as if it didn't exist", func(t *testing.T) {
		for _, req := range []struct{ method, path string }{
			{http.MethodGet, orderPath},
			{http.MethodPost, orderPath + "/cancel"},
			{http.MethodGet, "/api/orders/999999999"}, // really doesn't exist: same answer
		} {
			if rec := send(mux, req.method, req.path, otherCookie); rec.Code != http.StatusNotFound {
				t.Errorf("%s %s: status %d, want 404", req.method, req.path, rec.Code)
			}
		}
	})

	t.Run("another user's order list doesn't include it", func(t *testing.T) {
		rec := send(mux, http.MethodGet, "/api/orders", otherCookie)
		var got listResponse
		json.NewDecoder(rec.Body).Decode(&got)
		if rec.Code != http.StatusOK || len(got.Items) != 0 {
			t.Errorf("status %d, %d orders; want 200 and none", rec.Code, len(got.Items))
		}
	})

	t.Run("guests must sign in", func(t *testing.T) {
		if rec := send(mux, http.MethodGet, orderPath, nil); rec.Code != http.StatusUnauthorized {
			t.Errorf("status %d, want 401", rec.Code)
		}
	})
}
