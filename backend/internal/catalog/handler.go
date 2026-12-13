package catalog

import (
	"errors"
	"net/http"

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

// GET /api/products?platform=&region=&type=&minPrice=&maxPrice=&sort=&page=&pageSize=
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
		SortOptions: sortOptions,
		Facets:      facets,
	})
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
