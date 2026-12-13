// Package deals is the "Hot deals" homepage block: in-stock products whose cheapest offer is discounted
// (it has an old price), biggest discount first.
package deals

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/catalog"
	"marketplace/internal/httpx"
)

// viewAllURL is the store sorted by discount, which lists these deals first.
const viewAllURL = "/store?sort=discount"

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/deals", h.get)
}

// GET /api/blocks/deals?limit=
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	limit, err := blocks.ParseLimit(r.URL.Query())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	items, err := h.deals(r.Context(), limit)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, blocks.ProductRow{Items: items, ViewAllURL: viewAllURL})
}

// deals is this block's data source: the cheapest in-stock offer's old price in the product_listing view.
// The discount is a fraction (0.25 = 25% off), so a 5 € saving on a 10 € game beats 6 € off 60 €.
func (h *Handler) deals(ctx context.Context, limit int) ([]catalog.ProductSummary, error) {
	rows, err := h.db.Query(ctx, `
		SELECT `+catalog.SummaryColumns+`
		FROM product_listing
		WHERE min_old_price_cents IS NOT NULL  -- set only when the cheapest in-stock offer is discounted
		ORDER BY 1 - min_price_cents::numeric / min_old_price_cents DESC, units_sold DESC, id
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("deals: %w", err)
	}
	return catalog.CollectSummaries(rows)
}
