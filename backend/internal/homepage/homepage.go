// Package homepage serves the homepage layout: which blocks the page shows and in what order, read from
// the homepage_blocks table. It returns no block content: each block type has its own package and
// endpoint (see internal/blocks), which the frontend calls separately, so one slow or failing block
// never holds up the others.
package homepage

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/httpx"
)

// Block is one entry of the layout.
type Block struct {
	ID    int64  `json:"id"`
	Type  string `json:"type"`  // e.g. hero_banner, best_sellers; the frontend skips types it doesn't know
	Title string `json:"title"` // section heading; may be empty (the hero banner has none)
	// Config holds per-type settings as stored, e.g. {"limit": 10}. It is passed through as raw JSON
	// because its shape depends on the type, and only that type's frontend component reads it.
	Config json.RawMessage `json:"config"`
}

type response struct {
	Blocks []Block `json:"blocks"`
}

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/homepage", h.get)
}

// GET /api/homepage
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	blocks, err := h.enabledBlocks(r.Context())
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response{Blocks: blocks})
}

// enabledBlocks returns the enabled blocks in display order. Blocks with the same position keep the
// order they were added in (id), so the result never changes between requests.
func (h *Handler) enabledBlocks(ctx context.Context) ([]Block, error) {
	rows, err := h.db.Query(ctx, `
		SELECT id, type, title, config
		FROM homepage_blocks
		WHERE enabled
		ORDER BY position, id`)
	if err != nil {
		return nil, fmt.Errorf("list homepage blocks: %w", err)
	}
	defer rows.Close()

	blocks := []Block{}
	for rows.Next() {
		var b Block
		if err := rows.Scan(&b.ID, &b.Type, &b.Title, &b.Config); err != nil {
			return nil, fmt.Errorf("scan homepage block: %w", err)
		}
		blocks = append(blocks, b)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate homepage blocks: %w", err)
	}
	return blocks, nil
}
