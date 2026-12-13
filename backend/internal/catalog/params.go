package catalog

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"
)

const (
	defaultPageSize = 24
	maxPageSize     = 60
	defaultSort     = "popular"
	relevanceSort   = "relevance" // only offered (and the default) when searching
)

// relevanceOption is listed before the other sorts when there is a search query.
var relevanceOption = Option{Value: relevanceSort, Label: "Relevance"}

// sortOptions are the sorts the API accepts, in the order the UI shows them.
var sortOptions = []Option{
	{Value: "popular", Label: "Most popular"},
	{Value: "price_asc", Label: "Price: low to high"},
	{Value: "price_desc", Label: "Price: high to low"},
	{Value: "newest", Label: "Newest"},
	{Value: "discount", Label: "Biggest discount"},
	{Value: "name", Label: "Name: A to Z"},
}

// sortSQL maps each sort value to a fixed ORDER BY clause, so user input never reaches the SQL text.
// "relevance" isn't here: its ORDER BY depends on the query (see searchRank in search.go).
// "id" is the final tie-breaker so pagination is stable. Out-of-stock products (NULL price) go last.
var sortSQL = map[string]string{
	"popular":    "units_sold DESC, id",
	"price_asc":  "min_price_cents ASC NULLS LAST, id",
	"price_desc": "min_price_cents DESC NULLS LAST, id",
	"newest":     "release_date DESC NULLS LAST, id",
	// Discount of the cheapest offer as a fraction; products without a deal have NULL and go last.
	// The deals homepage block links here ("View all") and orders its row the same way.
	"discount": "1 - min_price_cents::numeric / min_old_price_cents DESC NULLS LAST, units_sold DESC, id",
	"name":     "name, id",
}

// ListParams are the validated query parameters of GET /api/products.
type ListParams struct {
	Query         string   // normalized search text; "" = no search
	Platforms     []string // empty = no filter
	Regions       []string
	Types         []string
	MinPriceCents *int64 // nil = no lower bound
	MaxPriceCents *int64
	Sort          string
	Page          int // 1-based
	PageSize      int
}

// parseListParams reads and validates the query string, e.g.
// ?q=elden&platform=steam,xbox&region=europe&type=game&minPrice=500&maxPrice=3000&sort=price_asc&page=2&pageSize=24
// Multi-value filters are comma-separated. Prices are in cents.
func parseListParams(q url.Values) (ListParams, error) {
	p := ListParams{
		Sort:     defaultSort,
		Page:     1,
		PageSize: defaultPageSize,
	}

	var err error
	if p.Query, err = normalizeQuery(q.Get("q")); err != nil {
		return p, err
	}
	if p.Query != "" {
		p.Sort = relevanceSort // search results default to best match first
	}
	if p.Platforms, err = parseOptionList(q.Get("platform"), platforms, "platform"); err != nil {
		return p, err
	}
	if p.Regions, err = parseOptionList(q.Get("region"), regions, "region"); err != nil {
		return p, err
	}
	if p.Types, err = parseOptionList(q.Get("type"), productTypes, "type"); err != nil {
		return p, err
	}
	if p.MinPriceCents, err = parseOptionalCents(q.Get("minPrice"), "minPrice"); err != nil {
		return p, err
	}
	if p.MaxPriceCents, err = parseOptionalCents(q.Get("maxPrice"), "maxPrice"); err != nil {
		return p, err
	}

	switch s := q.Get("sort"); {
	case s == "" || s == relevanceSort:
		// Keep the default: relevance when searching, popular otherwise. Asking for relevance without a
		// query isn't an error (nothing to be relevant to); the response's "sort" says which sort was used.
	case sortSQL[s] == "":
		return p, fmt.Errorf("unknown sort %q", s)
	default:
		p.Sort = s
	}
	if s := q.Get("page"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 {
			return p, fmt.Errorf("page must be a positive integer")
		}
		p.Page = n
	}
	if s := q.Get("pageSize"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 || n > maxPageSize {
			return p, fmt.Errorf("pageSize must be between 1 and %d", maxPageSize)
		}
		p.PageSize = n
	}

	return p, nil
}

// sortOptionsFor lists the sorts the UI should offer: "Relevance" comes first when searching.
func sortOptionsFor(p ListParams) []Option {
	if p.Query == "" {
		return sortOptions
	}
	return append([]Option{relevanceOption}, sortOptions...)
}

// parseOptionList splits "a,b" and checks every value is allowed. Empty input means "no filter".
func parseOptionList(raw string, allowed []Option, name string) ([]string, error) {
	if raw == "" {
		return nil, nil
	}
	var values []string
	for _, v := range strings.Split(raw, ",") {
		v = strings.TrimSpace(v)
		if v == "" {
			continue
		}
		if !isValidOption(allowed, v) {
			return nil, fmt.Errorf("unknown %s %q", name, v)
		}
		values = append(values, v)
	}
	return values, nil
}

func parseOptionalCents(raw, name string) (*int64, error) {
	if raw == "" {
		return nil, nil
	}
	n, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || n < 0 {
		return nil, fmt.Errorf("%s must be a non-negative integer (cents)", name)
	}
	return &n, nil
}
