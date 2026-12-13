package catalog

import (
	"errors"
	"net/http"
	"unicode/utf8"

	"marketplace/internal/httpx"
)

// Handler exposes the catalog over HTTP.
type Handler struct {
	repo *Repo
}

func NewHandler(repo *Repo) *Handler {
	return &Handler{repo: repo}
}

// Register adds the catalog routes to mux.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/products", h.listProducts)
	mux.HandleFunc("GET /api/products/{slug}", h.getProduct)
	mux.HandleFunc("GET /api/products/{slug}/related", h.relatedProducts)
	mux.HandleFunc("GET /api/search/suggest", h.suggest)
}

type listResponse struct {
	Items       []ProductSummary `json:"items"`
	Page        int              `json:"page"`
	PageSize    int              `json:"pageSize"`
	Total       int              `json:"total"`
	TotalPages  int              `json:"totalPages"`
	Sort        string           `json:"sort"`
	SortOptions []Option         `json:"sortOptions"`
	Facets      Facets           `json:"facets"`
}

// GET /api/products?q=&platform=&region=&type=&minPrice=&maxPrice=&sort=&page=&pageSize=
func (h *Handler) listProducts(w http.ResponseWriter, r *http.Request) {
	params, err := parseListParams(r.URL.Query())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	items, total, err := h.repo.ListProducts(r.Context(), params)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	facets, err := h.repo.Facets(r.Context(), params)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, listResponse{
		Items:       items,
		Page:        params.Page,
		PageSize:    params.PageSize,
		Total:       total,
		TotalPages:  (total + params.PageSize - 1) / params.PageSize, // integer ceiling division
		Sort:        params.Sort,
		SortOptions: sortOptionsFor(params),
		Facets:      facets,
	})
}

const (
	suggestLimit     = 6
	suggestMinLength = 2 // characters; a single letter matches nearly everything
)

type suggestResponse struct {
	Query string           `json:"query"` // the normalized query these results are for
	Items []ProductSummary `json:"items"` // best matches first, at most suggestLimit
	Total int              `json:"total"` // all matches, for "See all N results"
}

// GET /api/search/suggest?q= — the header search dropdown.
// Same matching and ranking as GET /api/products?q=, just the first few results.
func (h *Handler) suggest(w http.ResponseWriter, r *http.Request) {
	query, err := normalizeQuery(r.URL.Query().Get("q"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if utf8.RuneCountInString(query) < suggestMinLength {
		httpx.WriteJSON(w, http.StatusOK, suggestResponse{Query: query, Items: []ProductSummary{}})
		return
	}

	params := ListParams{Query: query, Sort: relevanceSort, Page: 1, PageSize: suggestLimit}
	items, total, err := h.repo.ListProducts(r.Context(), params)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, suggestResponse{Query: query, Items: items, Total: total})
}

// GET /api/products/{slug}
func (h *Handler) getProduct(w http.ResponseWriter, r *http.Request) {
	product, err := h.repo.ProductBySlug(r.Context(), r.PathValue("slug"))
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "product not found")
		return
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, product)
}

const relatedLimit = 8

type relatedResponse struct {
	Items []ProductSummary `json:"items"`
}

// GET /api/products/{slug}/related — "You might also like" on the product page.
// A separate endpoint so the page shows the product first and loads these independently.
func (h *Handler) relatedProducts(w http.ResponseWriter, r *http.Request) {
	items, err := h.repo.RelatedProducts(r.Context(), r.PathValue("slug"), relatedLimit)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "product not found")
		return
	}
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, relatedResponse{Items: items})
}
