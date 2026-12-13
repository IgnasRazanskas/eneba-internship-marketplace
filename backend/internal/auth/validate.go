package auth

import (
	"errors"
	"net/mail"
	"strings"
	"unicode/utf8"
)

const (
	maxEmailLength    = 254 // the longest address SMTP allows
	minPasswordLength = 8   // characters
	maxPasswordBytes  = 72  // bcrypt ignores everything after 72 bytes, so longer passwords are rejected
)

// normalizeEmail trims and lowercases an email, so "  Ann@Example.com" and "ann@example.com" are the
// same login. The database also has a unique index on lower(email) as a safety net.
func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// validateEmail checks an already normalized email. The messages are shown to the user as they are.
func validateEmail(email string) error {
	if email == "" {
		return errors.New("Email is required")
	}
	if len(email) > maxEmailLength {
		return errors.New("Email is too long")
	}

	// ParseAddress also accepts forms like `Ann <ann@example.com>`; we want the bare address only.
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address != email {
		return errors.New("Enter a valid email address")
	}
	// "ann@localhost" is a valid address on paper, but not one a shop customer has.
	_, domain, _ := strings.Cut(email, "@")
	if !strings.Contains(domain, ".") {
		return errors.New("Enter a valid email address")
	}
	return nil
}

// validateNewPassword checks the password chosen at registration.
func validateNewPassword(password string) error {
	if utf8.RuneCountInString(password) < minPasswordLength {
		return errors.New("Password must be at least 8 characters long")
	}
	if len(password) > maxPasswordBytes {
		return errors.New("Password is too long (at most 72 characters)")
	}
	return nil
}
