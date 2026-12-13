package auth

import (
	"errors"
	"net/http"

	"marketplace/internal/httpx"
)

// Handler exposes registration, sign-in, sign-out and "who am I" over HTTP.
type Handler struct {
	repo     *Repo
	sessions *Sessions
}

func NewHandler(repo *Repo, sessions *Sessions) *Handler {
	return &Handler{repo: repo, sessions: sessions}
}

// Register adds the auth routes to mux.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/register", h.register)
	mux.HandleFunc("POST /api/auth/login", h.login)
	mux.HandleFunc("POST /api/auth/logout", h.logout)
	mux.HandleFunc("GET /api/auth/me", h.me)
}

// POST /api/auth/register {"email", "password"} → 201 {"user"} and a session cookie.
func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	var req credentials
	if !httpx.ReadJSON(w, r, &req) {
		return
	}

	email := normalizeEmail(req.Email)
	if err := validateEmail(email); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := validateNewPassword(req.Password); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	hash, err := hashPassword(req.Password)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	user, err := h.repo.CreateUser(r.Context(), email, hash)
	if errors.Is(err, ErrEmailTaken) {
		httpx.WriteError(w, http.StatusConflict, "An account with this email already exists. Sign in instead.")
		return
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}

	// A new account is signed in straight away.
	if err := h.sessions.start(w, user.ID); err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, userResponse{User: &user})
}

// wrongCredentials is the one message for an unknown email and a wrong password alike,
// so the sign-in form can't be used to find out who has an account.
const wrongCredentials = "Incorrect email or password"

// POST /api/auth/login {"email", "password"} → 200 {"user"} and a session cookie.
func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var req credentials
	if !httpx.ReadJSON(w, r, &req) {
		return
	}

	email := normalizeEmail(req.Email)
	if email == "" || req.Password == "" {
		httpx.WriteError(w, http.StatusBadRequest, "Enter your email and password")
		return
	}

	user, hash, err := h.repo.UserByEmail(r.Context(), email)
	if errors.Is(err, ErrNotFound) {
		passwordMatches(dummyHash, req.Password) // same slow work as a real check; the result is ignored
		httpx.WriteError(w, http.StatusUnauthorized, wrongCredentials)
		return
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	if !passwordMatches(hash, req.Password) {
		httpx.WriteError(w, http.StatusUnauthorized, wrongCredentials)
		return
	}

	if err := h.sessions.start(w, user.ID); err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, userResponse{User: &user})
}

// POST /api/auth/logout → 204 and the session cookie removed. Works even when not signed in.
func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	h.sessions.end(w)
	w.WriteHeader(http.StatusNoContent)
}

// GET /api/auth/me → 200 {"user": {...}} when signed in, {"user": null} when not.
// "Not signed in" is a normal answer here, not an error: every page asks this on load.
func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	id, err := h.sessions.userID(r)
	if err != nil {
		if _, cookieErr := r.Cookie(cookieName); cookieErr == nil {
			h.sessions.end(w) // the cookie is expired or invalid: tidy it away
		}
		httpx.WriteJSON(w, http.StatusOK, userResponse{User: nil})
		return
	}

	user, err := h.repo.UserByID(r.Context(), id)
	if errors.Is(err, ErrNotFound) {
		// A valid token for an account that no longer exists (e.g. the database was reset).
		h.sessions.end(w)
		httpx.WriteJSON(w, http.StatusOK, userResponse{User: nil})
		return
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, userResponse{User: &user})
}
