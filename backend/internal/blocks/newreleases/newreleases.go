// Package newreleases is the "New releases" homepage block: in-stock products that are already out,
// most recently released first.
package newreleases

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/catalog"
	"marketplace/internal/httpx"
)

// viewAllURL is the store sorted by release date.
const viewAllURL = "/store?sort=newest"

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/new-releases", h.get)
}

// GET /api/blocks/new-releases?limit=
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	limit, err := blocks.ParseLimit(r.URL.Query())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	items, err := h.newReleases(r.Context(), limit)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, blocks.ProductRow{Items: items, ViewAllURL: viewAllURL})
}

// newReleases is this block's data source: products.release_date. Gift cards and subscriptions have
// no release date, so they never show up here; pre-orders (a date in the future) don't either.
func (h *Handler) newReleases(ctx context.Context, limit int) ([]catalog.ProductSummary, error) {
	rows, err := h.db.Query(ctx, `
		SELECT `+catalog.SummaryColumns+`
		FROM product_listing
		WHERE min_price_cents IS NOT NULL
		  AND release_date <= current_date
		ORDER BY release_date DESC, id
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("new releases: %w", err)
	}
	return catalog.CollectSummaries(rows)
}
