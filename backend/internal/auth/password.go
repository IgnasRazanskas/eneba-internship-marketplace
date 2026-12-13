package auth

import "golang.org/x/crypto/bcrypt"

// hashPassword returns the bcrypt hash to store. bcrypt salts every hash itself and is slow on purpose
// (cost 10 ≈ 50-100 ms), which makes guessing passwords from a leaked database expensive.
func hashPassword(password string) (string, error) {
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	return string(hash), err
}

// passwordMatches reports whether password is the one hash was made from.
func passwordMatches(hash, password string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}

// dummyHash is compared against when a sign-in email has no account. Doing the same slow bcrypt work
// either way means response times don't reveal which emails are registered.
// It is computed once, when the program starts (a package-level var initializer, like a static field).
var dummyHash, _ = hashPassword("not-a-real-password")
