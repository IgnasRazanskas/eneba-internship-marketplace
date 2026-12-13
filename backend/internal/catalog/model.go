// Package catalog serves the product catalog: the store listing (filters, sort, pagination, search),
// the header search suggestions, and single product pages with their seller offers.
package catalog

// Option is a machine value plus the human label the UI shows, e.g. {"steam", "Steam"}.
type Option struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// FacetValue is one filter checkbox: an option and how many products match it.
type FacetValue struct {
	Value string `json:"value"`
	Label string `json:"label"`
	Count int    `json:"count"`
}

// Facets holds the filter options for the store sidebar, with counts for the current filters.
type Facets struct {
	Platform []FacetValue `json:"platform"`
	Region   []FacetValue `json:"region"`
	Type     []FacetValue `json:"type"`
}

// ProductSummary is a product as shown on a store card.
// Pointer fields are nullable: nil becomes null in JSON.
type ProductSummary struct {
	ID               int64   `json:"id"`
	Slug             string  `json:"slug"`
	Name             string  `json:"name"`
	Platform         Option  `json:"platform"`
	Region           Option  `json:"region"`
	Type             Option  `json:"type"`
	Genre            *string `json:"genre"`
	CoverURL         *string `json:"coverUrl"`
	ReleaseDate      *string `json:"releaseDate"`      // YYYY-MM-DD
	MinPriceCents    *int64  `json:"minPriceCents"`    // cheapest offer with stock; nil = out of stock
	MinOldPriceCents *int64  `json:"minOldPriceCents"` // that offer's old price, if it's a deal
	OfferCount       int     `json:"offerCount"`       // offers that have stock
	// BestOffer is the cheapest offer with stock, for the "Add to cart" button on product cards.
	// nil (JSON null) when the product is out of stock.
	BestOffer *OfferRef `json:"bestOffer"`
}

// OfferRef identifies an offer and how many keys of it can be bought right now.
type OfferRef struct {
	ID    int64 `json:"id"`
	Stock int64 `json:"stock"`
}

// ProductDetail is everything the product page needs.
// Embedding ProductSummary puts all of its fields at the top level of the JSON object.
type ProductDetail struct {
	ProductSummary
	Description string     `json:"description"`
	RegionNote  string     `json:"regionNote"` // where the key can be activated, e.g. "Can be activated in any country."
	Activation  Activation `json:"activation"`
	Offers      []Offer    `json:"offers"` // cheapest first, so Offers[0] is the best price
}

// Activation tells the buyer how to redeem the code they receive.
type Activation struct {
	Summary string   `json:"summary"` // one line, e.g. "Activate on Steam"
	Steps   []string `json:"steps"`
}

// Offer is one seller's listing of a product. Only offers with stock are returned.
type Offer struct {
	ID            int64  `json:"id"`
	PriceCents    int64  `json:"priceCents"`
	OldPriceCents *int64 `json:"oldPriceCents"`
	Stock         int    `json:"stock"`
	Seller        Seller `json:"seller"`
}

type Seller struct {
	ID     int64   `json:"id"`
	Name   string  `json:"name"`
	Rating float64 `json:"rating"` // % positive feedback, 0-100
}
