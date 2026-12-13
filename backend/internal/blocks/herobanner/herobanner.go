// Package herobanner is the hero banner homepage block: the promo banners at the top of the page,
// read from the banners table.
package herobanner

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/httpx"
)

// Banner is one promo tile. The first one is shown largest.
type Banner struct {
	ID       int64   `json:"id"`
	Title    string  `json:"title"`
	Subtitle string  `json:"subtitle"`
	CTALabel string  `json:"ctaLabel"` // button text, e.g. "Browse games"
	LinkURL  string  `json:"linkUrl"`  // app path the banner opens, e.g. /store?type=game
	ImageURL *string `json:"imageUrl"` // nil = the frontend draws a gradient
}

type response struct {
	Items []Banner `json:"items"`
}

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/hero-banner", h.get)
}

// GET /api/blocks/hero-banner
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	banners, err := h.activeBanners(r.Context())
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response{Items: banners})
}

// activeBanners is this block's data source: the active rows of the banners table, in display order.
func (h *Handler) activeBanners(ctx context.Context) ([]Banner, error) {
	rows, err := h.db.Query(ctx, `
		SELECT id, title, subtitle, cta_label, link_url, image_url
		FROM banners
		WHERE active
		ORDER BY position, id`)
	if err != nil {
		return nil, fmt.Errorf("list banners: %w", err)
	}
	defer rows.Close()

	banners := []Banner{}
	for rows.Next() {
		var b Banner
		if err := rows.Scan(&b.ID, &b.Title, &b.Subtitle, &b.CTALabel, &b.LinkURL, &b.ImageURL); err != nil {
			return nil, fmt.Errorf("scan banner: %w", err)
		}
		banners = append(banners, b)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate banners: %w", err)
	}
	return banners, nil
}
