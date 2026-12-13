// Package blocks holds what the homepage's product-row blocks have in common. Each block type lives in its
// own subpackage with its own endpoint and SQL (bestsellers, deals, newreleases, herobanner); the layout
// that lists which blocks the homepage shows, in which order, is in package homepage.
package blocks

import (
	"fmt"
	"net/url"
	"strconv"

	"marketplace/internal/catalog"
)

// ProductRow is the response of every block that shows a row of product cards.
type ProductRow struct {
	Items      []catalog.ProductSummary `json:"items"`
	ViewAllURL string                   `json:"viewAllUrl"` // the store page listing the same kind of products
}

const (
	DefaultLimit = 10
	MaxLimit     = 24
)

// ParseLimit reads ?limit=, the number of products a row shows. The homepage layout passes it from the
// block's config; without it the row gets DefaultLimit products.
func ParseLimit(q url.Values) (int, error) {
	raw := q.Get("limit")
	if raw == "" {
		return DefaultLimit, nil
	}
	limit, err := strconv.Atoi(raw)
	if err != nil || limit < 1 || limit > MaxLimit {
		return 0, fmt.Errorf("limit must be a whole number from 1 to %d", MaxLimit)
	}
	return limit, nil
}
