// Package bestsellers is the "Best sellers" homepage block: the in-stock products with the most units sold
// in paid orders.
package bestsellers

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/catalog"
	"marketplace/internal/httpx"
)

// viewAllURL is the store sorted the same way, so "View all" continues the row.
const viewAllURL = "/store?sort=popular"

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/best-sellers", h.get)
}

// GET /api/blocks/best-sellers?limit=
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	limit, err := blocks.ParseLimit(r.URL.Query())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	items, err := h.bestSellers(r.Context(), limit)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, blocks.ProductRow{Items: items, ViewAllURL: viewAllURL})
}

// bestSellers is this block's data source: units_sold of the product_listing view.
func (h *Handler) bestSellers(ctx context.Context, limit int) ([]catalog.ProductSummary, error) {
	rows, err := h.db.Query(ctx, `
		SELECT `+catalog.SummaryColumns+`
		FROM product_listing
		WHERE min_price_cents IS NOT NULL  -- in stock
		ORDER BY units_sold DESC, id
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("best sellers: %w", err)
	}
	return catalog.CollectSummaries(rows)
}
