// Package httpx holds small HTTP helpers shared by every feature: JSON responses and middleware.
package httpx

import (
	"encoding/json"
	"log/slog"
	"net/http"
)

// WriteJSON sends v as a JSON response with the given status code.
func WriteJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Error("write json response", "err", err)
	}
}

// WriteError sends {"error": message}. Use it for errors the client should see.
func WriteError(w http.ResponseWriter, status int, message string) {
	WriteJSON(w, status, map[string]string{"error": message})
}

// InternalError logs the real error and sends a generic 500, so internals never leak to clients.
func InternalError(w http.ResponseWriter, r *http.Request, err error) {
	slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
	WriteError(w, http.StatusInternalServerError, "internal server error")
}
