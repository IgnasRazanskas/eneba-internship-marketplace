package auth

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestValidateEmail(t *testing.T) {
	tests := []struct {
		email string
		ok    bool
	}{
		{"ann@example.com", true},
		{"ann.lee+shop@mail.example.lt", true},
		{"", false},
		{"ann", false},
		{"ann@", false},
		{"@example.com", false},
		{"ann@localhost", false},              // no dot in the domain
		{"Ann <ann@example.com>", false},      // display-name form, not a bare address
		{"ann@example.com, bob@x.com", false}, // two addresses
		{strings.Repeat("a", 250) + "@example.com", false},
	}
	for _, tt := range tests {
		t.Run(tt.email, func(t *testing.T) {
			err := validateEmail(tt.email)
			if (err == nil) != tt.ok {
				t.Errorf("validateEmail(%q) error = %v, want ok = %v", tt.email, err, tt.ok)
			}
		})
	}
}

func TestNormalizeEmail(t *testing.T) {
	if got := normalizeEmail("  Ann@Example.COM "); got != "ann@example.com" {
		t.Errorf("normalizeEmail = %q, want %q", got, "ann@example.com")
	}
}

func TestValidateNewPassword(t *testing.T) {
	tests := []struct {
		name     string
		password string
		ok       bool
	}{
		{"8 characters", "abcdefgh", true},
		{"7 characters", "abcdefg", false},
		{"empty", "", false},
		{"8 non-ASCII characters (16 bytes) count as 8", "ąčęėįšųū", true},
		{"72 bytes", strings.Repeat("a", 72), true},
		{"73 bytes", strings.Repeat("a", 73), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateNewPassword(tt.password)
			if (err == nil) != tt.ok {
				t.Errorf("validateNewPassword error = %v, want ok = %v", err, tt.ok)
			}
		})
	}
}

func TestPasswordHash(t *testing.T) {
	hash, err := hashPassword("correct horse")
	if err != nil {
		t.Fatal(err)
	}
	if !passwordMatches(hash, "correct horse") {
		t.Error("the right password should match")
	}
	if passwordMatches(hash, "wrong horse") {
		t.Error("a wrong password should not match")
	}
}

const testSecret = "test-secret-that-is-at-least-32-bytes"

// requestWithCookie builds a request carrying whatever cookie the recorder's response set.
func requestWithCookie(rec *httptest.ResponseRecorder) *http.Request {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	for _, c := range rec.Result().Cookies() {
		r.AddCookie(c)
	}
	return r
}

func TestSessionRoundTrip(t *testing.T) {
	s := NewSessions(testSecret, true)
	rec := httptest.NewRecorder()
	if err := s.start(rec, 42); err != nil {
		t.Fatal(err)
	}

	cookie := rec.Result().Cookies()[0]
	if !cookie.HttpOnly || !cookie.Secure || cookie.SameSite != http.SameSiteLaxMode {
		t.Errorf("cookie flags = HttpOnly %v, Secure %v, SameSite %v", cookie.HttpOnly, cookie.Secure, cookie.SameSite)
	}

	id, err := s.userID(requestWithCookie(rec))
	if err != nil || id != 42 {
		t.Errorf("userID = %d, %v; want 42, nil", id, err)
	}
}

func TestSessionRejectsBadTokens(t *testing.T) {
	s := NewSessions(testSecret, false)
	now := time.Now()

	sign := func(method jwt.SigningMethod, key any, claims jwt.RegisteredClaims) string {
		token, err := jwt.NewWithClaims(method, claims).SignedString(key)
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	valid := jwt.RegisteredClaims{Subject: "42", ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour))}

	tests := []struct {
		name  string
		token string
	}{
		{"garbage", "not-a-jwt"},
		{"signed with another secret", sign(jwt.SigningMethodHS256, []byte("another-secret-that-is-32-bytes-long"), valid)},
		{"alg none", sign(jwt.SigningMethodNone, jwt.UnsafeAllowNoneSignatureType, valid)},
		{"expired", sign(jwt.SigningMethodHS256, []byte(testSecret),
			jwt.RegisteredClaims{Subject: "42", ExpiresAt: jwt.NewNumericDate(now.Add(-time.Minute))})},
		{"no expiry", sign(jwt.SigningMethodHS256, []byte(testSecret), jwt.RegisteredClaims{Subject: "42"})},
		{"subject not a number", sign(jwt.SigningMethodHS256, []byte(testSecret),
			jwt.RegisteredClaims{Subject: "admin", ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour))})},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, "/", nil)
			r.AddCookie(&http.Cookie{Name: cookieName, Value: tt.token})
			if id, err := s.userID(r); err == nil {
				t.Errorf("userID = %d, want an error", id)
			}
		})
	}
}

func TestRequireUser(t *testing.T) {
	s := NewSessions(testSecret, false)
	var seenID int64
	protected := s.RequireUser(func(w http.ResponseWriter, r *http.Request) {
		seenID = UserID(r.Context())
		w.WriteHeader(http.StatusOK)
	})

	// Without a cookie the handler never runs.
	rec := httptest.NewRecorder()
	protected(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusUnauthorized || seenID != 0 {
		t.Errorf("no cookie: status %d, seen id %d; want 401, 0", rec.Code, seenID)
	}

	// With a session cookie the handler runs and sees the user's id.
	login := httptest.NewRecorder()
	if err := s.start(login, 7); err != nil {
		t.Fatal(err)
	}
	rec = httptest.NewRecorder()
	protected(rec, requestWithCookie(login))
	if rec.Code != http.StatusOK || seenID != 7 {
		t.Errorf("with cookie: status %d, seen id %d; want 200, 7", rec.Code, seenID)
	}
}
