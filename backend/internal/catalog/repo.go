package catalog

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrNotFound is returned when a product doesn't exist.
var ErrNotFound = errors.New("not found")

// Repo runs the catalog's SQL queries.
type Repo struct {
	db *pgxpool.Pool
}

func NewRepo(db *pgxpool.Pool) *Repo {
	return &Repo{db: db}
}

// SummaryColumns are selected from the product_listing view in the order scanSummary expects.
// Other packages that list products (the homepage blocks) select these too and read the rows with
// CollectSummaries, so every product card in the API has the same shape and labels.
const SummaryColumns = `
	id, slug, name, platform, region, type, genre, cover_url,
	to_char(release_date, 'YYYY-MM-DD'), min_price_cents, min_old_price_cents, offer_count,
	best_offer_id, best_offer_stock`

// scanSummary reads one row selected with SummaryColumns.
// pgx.Row is an interface satisfied by both a single QueryRow result and a row of Query.
func scanSummary(row pgx.Row) (ProductSummary, error) {
	var s ProductSummary
	var platform, region, productType string
	var bestOfferID, bestOfferStock *int64 // both NULL when the product is out of stock
	err := row.Scan(
		&s.ID, &s.Slug, &s.Name, &platform, &region, &productType, &s.Genre, &s.CoverURL,
		&s.ReleaseDate, &s.MinPriceCents, &s.MinOldPriceCents, &s.OfferCount,
		&bestOfferID, &bestOfferStock,
	)
	if err != nil {
		return s, err
	}
	if bestOfferID != nil && bestOfferStock != nil {
		s.BestOffer = &OfferRef{ID: *bestOfferID, Stock: *bestOfferStock}
	}
	s.Platform = findOption(platforms, platform)
	s.Region = findOption(regions, region)
	s.Type = findOption(productTypes, productType)
	return s, nil
}

// CollectSummaries reads every row of a query that selected SummaryColumns, and closes rows.
// It returns an empty slice, not nil, when there are no rows, so the JSON is [] instead of null.
func CollectSummaries(rows pgx.Rows) ([]ProductSummary, error) {
	defer rows.Close()

	products := []ProductSummary{}
	for rows.Next() {
		s, err := scanSummary(rows)
		if err != nil {
			return nil, fmt.Errorf("scan product: %w", err)
		}
		products = append(products, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate products: %w", err)
	}
	return products, nil
}

// ListProducts returns one page of products matching p, plus the total number of matches.
func (r *Repo) ListProducts(ctx context.Context, p ListParams) ([]ProductSummary, int, error) {
	f := buildFilter(p, "")

	var total int
	countSQL := "SELECT count(*) FROM product_listing" + f.where()
	if err := r.db.QueryRow(ctx, countSQL, f.args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count products: %w", err)
	}

	orderBy := sortSQL[p.Sort]
	if p.Sort == relevanceSort {
		// parseListParams only picks relevance when there is a query, so f.rank is set.
		orderBy = f.rank + ", units_sold DESC, id"
	}

	limit := f.arg(p.PageSize)
	offset := f.arg((p.Page - 1) * p.PageSize)
	listSQL := "SELECT " + SummaryColumns + " FROM product_listing" + f.where() +
		" ORDER BY " + orderBy +
		" LIMIT " + limit + " OFFSET " + offset

	rows, err := r.db.Query(ctx, listSQL, f.args...)
	if err != nil {
		return nil, 0, fmt.Errorf("list products: %w", err)
	}
	products, err := CollectSummaries(rows)
	if err != nil {
		return nil, 0, err
	}
	return products, total, nil
}

// Facets returns the filter options with how many products each one would match.
func (r *Repo) Facets(ctx context.Context, p ListParams) (Facets, error) {
	var facets Facets
	var err error

	if facets.Platform, err = r.facet(ctx, p, dimPlatform, platforms); err != nil {
		return facets, err
	}
	if facets.Region, err = r.facet(ctx, p, dimRegion, regions); err != nil {
		return facets, err
	}
	if facets.Type, err = r.facet(ctx, p, dimType, productTypes); err != nil {
		return facets, err
	}
	return facets, nil
}

// facet counts products per value of one dimension, applying every filter except that dimension's own.
// Every option is returned (zero counts included) so the sidebar doesn't jump around.
func (r *Repo) facet(ctx context.Context, p ListParams, dimension string, options []Option) ([]FacetValue, error) {
	f := buildFilter(p, dimension)
	// dimension is one of our constants, never user input, so it is safe in the SQL text.
	query := "SELECT " + dimension + ", count(*) FROM product_listing" + f.where() + " GROUP BY " + dimension

	rows, err := r.db.Query(ctx, query, f.args...)
	if err != nil {
		return nil, fmt.Errorf("facet %s: %w", dimension, err)
	}
	defer rows.Close()

	counts := map[string]int{}
	for rows.Next() {
		var value string
		var count int
		if err := rows.Scan(&value, &count); err != nil {
			return nil, fmt.Errorf("scan facet %s: %w", dimension, err)
		}
		counts[value] = count
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate facet %s: %w", dimension, err)
	}

	result := make([]FacetValue, 0, len(options))
	for _, o := range options {
		result = append(result, FacetValue{Value: o.Value, Label: o.Label, Count: counts[o.Value]})
	}
	return result, nil
}

// ProductBySlug returns a product with its in-stock offers, cheapest first.
func (r *Repo) ProductBySlug(ctx context.Context, slug string) (ProductDetail, error) {
	var d ProductDetail

	row := r.db.QueryRow(ctx,
		"SELECT "+SummaryColumns+" FROM product_listing WHERE slug = $1", slug)
	summary, err := scanSummary(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	if err != nil {
		return d, fmt.Errorf("get product: %w", err)
	}
	d.ProductSummary = summary

	err = r.db.QueryRow(ctx, `SELECT description FROM products WHERE id = $1`, d.ID).Scan(&d.Description)
	if err != nil {
		return d, fmt.Errorf("get product description: %w", err)
	}

	d.RegionNote = regionNotes[summary.Region.Value]
	d.Activation = activationGuideFor(summary.Platform.Value, summary.Type.Value)

	d.Offers, err = r.offersForProduct(ctx, d.ID)
	if err != nil {
		return d, err
	}
	return d, nil
}

// RelatedProducts returns up to limit in-stock products similar to the one with the given slug, most similar first.
//
// Similarity is a score: one point for each of type, genre and platform that matches, plus pg_trgm's
// similarity of the two names (0 to 1). The name part lifts the same series to the top
// ("Elden Ring" for its DLC, "Steam Gift Card 50 EUR" for the 20 EUR card); ties go to the best-selling product.
func (r *Repo) RelatedProducts(ctx context.Context, slug string, limit int) ([]ProductSummary, error) {
	var exists bool
	err := r.db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM products WHERE slug = $1)`, slug).Scan(&exists)
	if err != nil {
		return nil, fmt.Errorf("check product: %w", err)
	}
	if !exists {
		return nil, ErrNotFound
	}

	// The inner query computes the score; the outer one selects SummaryColumns without the
	// "ambiguous column" problem a self-join would have.
	rows, err := r.db.Query(ctx, `
		SELECT `+SummaryColumns+`
		FROM (
			SELECT l.*,
			       (l.type = t.type)::int
			     + (l.genre IS NOT DISTINCT FROM t.genre)::int
			     + (l.platform = t.platform)::int
			     + similarity(search_normalize(l.name), search_normalize(t.name)) AS score
			FROM product_listing l
			JOIN products t ON t.slug = $1 AND l.id <> t.id
			WHERE l.min_price_cents IS NOT NULL
		) related
		ORDER BY score DESC, units_sold DESC, id
		LIMIT $2`, slug, limit)
	if err != nil {
		return nil, fmt.Errorf("related products: %w", err)
	}
	return CollectSummaries(rows)
}

func (r *Repo) offersForProduct(ctx context.Context, productID int64) ([]Offer, error) {
	rows, err := r.db.Query(ctx, `
		SELECT o.id, o.price_cents, o.old_price_cents, stock.available,
		       s.id, s.name, s.rating::float8
		FROM offers o
		JOIN sellers s ON s.id = o.seller_id
		JOIN LATERAL (
			SELECT count(*) AS available
			FROM sellable_keys k  -- available keys plus expired reservations (migration 0004)
			WHERE k.offer_id = o.id
		) stock ON true
		WHERE o.product_id = $1
		  AND stock.available > 0
		ORDER BY o.price_cents, o.id`, productID)
	if err != nil {
		return nil, fmt.Errorf("list offers: %w", err)
	}
	defer rows.Close()

	offers := []Offer{}
	for rows.Next() {
		var o Offer
		err := rows.Scan(&o.ID, &o.PriceCents, &o.OldPriceCents, &o.Stock,
			&o.Seller.ID, &o.Seller.Name, &o.Seller.Rating)
		if err != nil {
			return nil, fmt.Errorf("scan offer: %w", err)
		}
		offers = append(offers, o)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate offers: %w", err)
	}
	return offers, nil
}
