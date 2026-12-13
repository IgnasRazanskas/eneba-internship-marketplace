// Package auth handles accounts and sessions: register and sign in with email + password,
// sign out, "who am I", and the middleware that protects routes for signed-in users only.
//
// Passwords are stored as bcrypt hashes. A session is a signed JWT (user id + expiry) kept in an
// httpOnly cookie, so page scripts can never read it and the browser sends it on every /api request.
package auth

import "errors"

// User is an account as the API returns it. The password hash never leaves the repo.
type User struct {
	ID    int64  `json:"id"`
	Email string `json:"email"`
}

// credentials is the body of POST /api/auth/register and POST /api/auth/login.
type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// userResponse wraps the user so "not signed in" can be {"user": null} instead of an error.
type userResponse struct {
	User *User `json:"user"`
}

var (
	// ErrNotFound is returned when no account matches the email or id.
	ErrNotFound = errors.New("user not found")
	// ErrEmailTaken is returned when registering an email that already has an account.
	ErrEmailTaken = errors.New("email already registered")
)
