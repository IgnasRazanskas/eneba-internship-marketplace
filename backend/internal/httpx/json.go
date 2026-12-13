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

// maxBodyBytes caps request bodies. The API only receives small JSON objects (credentials, carts).
const maxBodyBytes = 64 << 10 // 64 KiB

// ReadJSON decodes the request body into dst. On failure it has already sent a 400 response,
// so the handler just returns:
//
//	if !httpx.ReadJSON(w, r, &req) { return }
func ReadJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields() // a misspelled field is a client bug, better to say so than to ignore it

	if err := dec.Decode(dst); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return false
	}
	return true
}
