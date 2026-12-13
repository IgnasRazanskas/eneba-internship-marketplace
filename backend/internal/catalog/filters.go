package catalog

import (
	"fmt"
	"strings"
)

// sqlFilter collects WHERE conditions and their arguments for a dynamic query.
// Values are always passed as $n placeholders, never concatenated into the SQL text.
type sqlFilter struct {
	conditions []string
	args       []any
	rank       string // ORDER BY expression for the "relevance" sort; "" when there is no search query
}

// arg stores a value and returns its placeholder ("$1", "$2", ...).
func (f *sqlFilter) arg(value any) string {
	f.args = append(f.args, value)
	return fmt.Sprintf("$%d", len(f.args))
}

// where returns " WHERE a AND b ..." or "" when there are no conditions.
func (f *sqlFilter) where() string {
	if len(f.conditions) == 0 {
		return ""
	}
	return " WHERE " + strings.Join(f.conditions, " AND ")
}

// Filter dimensions. Each one is also a column name in the product_listing view.
const (
	dimPlatform = "platform"
	dimRegion   = "region"
	dimType     = "type"
)

// buildFilter turns ListParams into WHERE conditions on the product_listing view.
//
// skipDimension leaves one filter out. Facet counts need this: the "Platform" checkboxes
// should show how many products each platform would have given all the *other* filters,
// otherwise ticking "Steam" would make every other platform show 0.
// Pass "" to apply every filter.
func buildFilter(p ListParams, skipDimension string) *sqlFilter {
	f := &sqlFilter{}

	// The search query narrows every facet too, so it is never skipped.
	if p.Query != "" {
		f.rank = addSearch(f, p.Query)
	}

	if len(p.Platforms) > 0 && skipDimension != dimPlatform {
		f.conditions = append(f.conditions, "platform = ANY("+f.arg(p.Platforms)+")")
	}
	if len(p.Regions) > 0 && skipDimension != dimRegion {
		f.conditions = append(f.conditions, "region = ANY("+f.arg(p.Regions)+")")
	}
	if len(p.Types) > 0 && skipDimension != dimType {
		f.conditions = append(f.conditions, "type = ANY("+f.arg(p.Types)+")")
	}
	// Price filters compare against the cheapest in-stock offer, so they also hide out-of-stock products.
	if p.MinPriceCents != nil {
		f.conditions = append(f.conditions, "min_price_cents >= "+f.arg(*p.MinPriceCents))
	}
	if p.MaxPriceCents != nil {
		f.conditions = append(f.conditions, "min_price_cents <= "+f.arg(*p.MaxPriceCents))
	}

	return f
}
