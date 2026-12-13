package catalog

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// Search matches product names in two ways, on accent-folded lowercase text (search_normalize, migration 0003):
//
//  1. contains: the name contains the query ("ring" → "Elden Ring"), for partial names.
//  2. fuzzy:    pg_trgm's word_similarity is at least fuzzyThreshold ("hollw knigt" → "Hollow Knight"), for typos.
//
// word_similarity compares the query with the best-matching part of the name (0 = nothing in common,
// 1 = the query appears exactly), so long names aren't penalised. The threshold was picked by trying typos
// against the seed catalog: 0.5 still catches two-typo queries such as "stardw valey" (0.56), while
// unrelated names stay below about 0.45.
//
// Why a plain function call and not pg_trgm's `<%` operator: the operator could use a GIN trigram index, but
// its threshold is a session setting (pg_trgm.word_similarity_threshold, default 0.6, too strict for typos),
// which is easy to lose behind a connection pooler. With a catalog of this size Postgres scans the table
// anyway; for a large catalog, switch to the operator and set the threshold per transaction.
const (
	fuzzyThreshold = "0.5" // a constant in the SQL text, not user input
	minFuzzyLength = 3     // shorter queries match almost every name fuzzily, so they only use "contains"
	maxQueryLength = 100   // characters
)

// normalizedName is the accent-folded lowercase product name, as an SQL expression.
const normalizedName = "search_normalize(name)"

// normalizeQuery trims the query and collapses runs of whitespace: "  elden   ring " → "elden ring".
func normalizeQuery(raw string) (string, error) {
	// Postgres rejects invalid UTF-8 with an error; catch it here so the client gets a 400, not a 500.
	if !utf8.ValidString(raw) {
		return "", fmt.Errorf("q must be valid UTF-8 text")
	}
	q := strings.Join(strings.Fields(raw), " ")
	if utf8.RuneCountInString(q) > maxQueryLength {
		return "", fmt.Errorf("q must be at most %d characters", maxQueryLength)
	}
	return q, nil
}

// addSearch adds the name-matching condition to f and returns the relevance ORDER BY expression.
func addSearch(f *sqlFilter, query string) (rank string) {
	q := "search_normalize(" + f.arg(query) + ")"

	match := fmt.Sprintf("strpos(%s, %s) > 0", normalizedName, q)
	if utf8.RuneCountInString(query) >= minFuzzyLength {
		match += fmt.Sprintf(" OR word_similarity(%s, %s) >= %s", q, normalizedName, fuzzyThreshold)
	}
	f.conditions = append(f.conditions, "("+match+")")

	return searchRank(q)
}

// searchRank orders matches best first: exact name, then names starting with the query, then names with a
// word starting with it, then names containing it anywhere, then typo-only matches. Within a tier the closer
// trigram match wins. %[1]s is the name expression and %[2]s the query expression.
// The caller adds popularity and id as final tie-breakers.
func searchRank(q string) string {
	return fmt.Sprintf(`CASE
			WHEN %[1]s = %[2]s THEN 0
			WHEN starts_with(%[1]s, %[2]s) THEN 1
			WHEN strpos(%[1]s, ' ' || %[2]s) > 0 THEN 2
			WHEN strpos(%[1]s, %[2]s) > 0 THEN 3
			ELSE 4
		END, word_similarity(%[2]s, %[1]s) DESC`, normalizedName, q)
}
