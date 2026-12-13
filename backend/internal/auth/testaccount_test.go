package auth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"marketplace/internal/testdb"
)

// The shared test account (migration 0007) must accept the password the sign-in page shows.
func TestTestAccountCanSignIn(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	pool, cleanup, err := testdb.Create(ctx)
	if err != nil {
		t.Skipf("no test database: %v", err)
	}
	defer cleanup()

	mux := http.NewServeMux()
	NewHandler(NewRepo(pool), NewSessions("test-secret-test-secret-test-secret", false)).Register(mux)

	login := func(password string) *httptest.ResponseRecorder {
		body := `{"email": "test@example.com", "password": "` + password + `"}`
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	rec := login("keyhub-test")
	if rec.Code != http.StatusOK {
		t.Fatalf("sign in: status %d, want 200; body %s", rec.Code, rec.Body)
	}
	if !strings.Contains(rec.Header().Get("Set-Cookie"), "session=") {
		t.Error("sign in set no session cookie")
	}

	if rec := login("wrong-password"); rec.Code != http.StatusUnauthorized {
		t.Errorf("wrong password: status %d, want 401", rec.Code)
	}
}
