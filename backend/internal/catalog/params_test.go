package catalog

import (
	"net/url"
	"strings"
	"testing"
)

func TestParseListParamsSearch(t *testing.T) {
	tests := []struct {
		name      string
		query     string // raw query string
		wantQ     string
		wantSort  string
		wantError bool
	}{
		{name: "no search keeps popular", query: "", wantQ: "", wantSort: "popular"},
		{name: "search defaults to relevance", query: "q=elden", wantQ: "elden", wantSort: "relevance"},
		{name: "whitespace is collapsed", query: "q=%20%20elden%20%20%20ring%20", wantQ: "elden ring", wantSort: "relevance"},
		{name: "blank search is no search", query: "q=%20%20", wantQ: "", wantSort: "popular"},
		{name: "explicit sort wins over relevance", query: "q=elden&sort=price_asc", wantQ: "elden", wantSort: "price_asc"},
		{name: "relevance without a query falls back", query: "sort=relevance", wantQ: "", wantSort: "popular"},
		{name: "unknown sort is an error", query: "sort=cheapest", wantError: true},
		{name: "too long query is an error", query: "q=" + strings.Repeat("a", maxQueryLength+1), wantError: true},
		{name: "invalid UTF-8 is an error", query: "q=%FF%FE", wantError: true},
		{name: "max length query is fine", query: "q=" + strings.Repeat("a", maxQueryLength), wantQ: strings.Repeat("a", maxQueryLength), wantSort: "relevance"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			values, err := url.ParseQuery(tt.query)
			if err != nil {
				t.Fatalf("bad test query: %v", err)
			}

			p, err := parseListParams(values)
			if tt.wantError {
				if err == nil {
					t.Fatalf("expected an error, got params %+v", p)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if p.Query != tt.wantQ {
				t.Errorf("Query = %q, want %q", p.Query, tt.wantQ)
			}
			if p.Sort != tt.wantSort {
				t.Errorf("Sort = %q, want %q", p.Sort, tt.wantSort)
			}
		})
	}
}

func TestSortOptionsFor(t *testing.T) {
	if got := sortOptionsFor(ListParams{}); got[0].Value != "popular" {
		t.Errorf("without a query the first option = %q, want popular", got[0].Value)
	}
	withQuery := sortOptionsFor(ListParams{Query: "elden"})
	if withQuery[0].Value != relevanceSort {
		t.Errorf("with a query the first option = %q, want relevance", withQuery[0].Value)
	}
	if len(withQuery) != len(sortOptions)+1 {
		t.Errorf("with a query got %d options, want %d", len(withQuery), len(sortOptions)+1)
	}
}
