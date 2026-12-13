package auth

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"marketplace/internal/httpx"
)

const (
	cookieName = "session"
	sessionTTL = 7 * 24 * time.Hour // signed-in users stay signed in for a week
)

// Sessions issues and checks session cookies. A session is a JWT signed with HMAC-SHA256: the payload
// says which user it is for and until when, and the signature proves the server made it. Nothing is
// stored server-side, so checking a session needs no database query.
type Sessions struct {
	secret []byte
	secure bool // Secure cookie flag: only send over HTTPS. Off locally, where the dev server is plain HTTP.
}

func NewSessions(secret string, secure bool) *Sessions {
	return &Sessions{secret: []byte(secret), secure: secure}
}

// start signs a token for userID and sets it as the session cookie.
func (s *Sessions) start(w http.ResponseWriter, userID int64) error {
	now := time.Now()
	claims := jwt.RegisteredClaims{
		Subject:   strconv.FormatInt(userID, 10), // "sub" is a string in the JWT standard
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(sessionTTL)),
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(s.secret)
	if err != nil {
		return err
	}

	http.SetCookie(w, s.cookie(token, int(sessionTTL.Seconds())))
	return nil
}

// end removes the session cookie from the browser.
func (s *Sessions) end(w http.ResponseWriter) {
	http.SetCookie(w, s.cookie("", -1)) // MaxAge < 0 tells the browser to delete it now
}

func (s *Sessions) cookie(value string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     cookieName,
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true, // invisible to JavaScript, so an XSS bug can't steal the session
		Secure:   s.secure,
		// Lax: the browser doesn't attach the cookie to POSTs coming from other sites,
		// which blocks cross-site request forgery against checkout and the other actions.
		SameSite: http.SameSiteLaxMode,
	}
}

// errNoSession covers every reason a request isn't signed in: no cookie, a bad signature, expired.
var errNoSession = errors.New("no valid session")

// userID returns the signed-in user's id from the request's session cookie.
func (s *Sessions) userID(r *http.Request) (int64, error) {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return 0, errNoSession
	}

	var claims jwt.RegisteredClaims
	_, err = jwt.ParseWithClaims(cookie.Value, &claims,
		func(*jwt.Token) (any, error) { return s.secret, nil },
		// Only accept the algorithm we sign with: a classic JWT attack is a token that says "alg: none".
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithExpirationRequired(),
	)
	if err != nil {
		return 0, errNoSession
	}

	id, err := strconv.ParseInt(claims.Subject, 10, 64)
	if err != nil {
		return 0, errNoSession
	}
	return id, nil
}

// contextKey is a private type, so no other package can read or overwrite our context value by accident.
type contextKey struct{}

// RequireUser wraps a handler that is only for signed-in users. Without a valid session it answers
// 401; otherwise the handler can read the user's id with UserID(r.Context()).
func (s *Sessions) RequireUser(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := s.userID(r)
		if err != nil {
			httpx.WriteError(w, http.StatusUnauthorized, "sign in required")
			return
		}
		ctx := context.WithValue(r.Context(), contextKey{}, id)
		next(w, r.WithContext(ctx))
	}
}

// UserID returns the id RequireUser stored in the context. Only call it inside a RequireUser handler.
func UserID(ctx context.Context) int64 {
	id, _ := ctx.Value(contextKey{}).(int64)
	return id
}
