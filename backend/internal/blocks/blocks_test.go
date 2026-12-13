// The tests are in package blocks_test (an external test package), so they can import the block
// subpackages, which themselves import package blocks.
package blocks_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/blocks/bestsellers"
	"marketplace/internal/blocks/deals"
	"marketplace/internal/blocks/herobanner"
	"marketplace/internal/blocks/newreleases"
	"marketplace/internal/testdb"
)

var (
	testPool  *pgxpool.Pool
	testDBErr error
)

func TestMain(m *testing.M) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	pool, cleanup, err := testdb.Create(ctx)
	cancel()
	testPool, testDBErr = pool, err

	code := m.Run()
	if cleanup != nil {
		cleanup()
	}
	os.Exit(code)
}

func TestParseLimit(t *testing.T) {
	tests := []struct {
		query   string
		want    int
		wantErr bool
	}{
		{query: "", want: blocks.DefaultLimit},
		{query: "limit=5", want: 5},
		{query: "limit=1", want: 1},
		{query: "limit=24", want: blocks.MaxLimit},
		{query: "limit=0", wantErr: true},
		{query: "limit=25", wantErr: true},
		{query: "limit=-3", wantErr: true},
		{query: "limit=ten", wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.query, func(t *testing.T) {
			q, _ := url.ParseQuery(tt.query)
			got, err := blocks.ParseLimit(q)
			if tt.wantErr {
				if err == nil {
					t.Errorf("ParseLimit(%q) = %d, want an error", tt.query, got)
				}
				return
			}
			if err != nil || got != tt.want {
				t.Errorf("ParseLimit(%q) = %d, %v; want %d", tt.query, got, err, tt.want)
			}
		})
	}
}

// server registers every block endpoint the way main.go does, on the seeded test database.
func server(t *testing.T) *http.ServeMux {
	t.Helper()
	if testPool == nil {
		t.Skipf("no test database: %v", testDBErr)
	}
	mux := http.NewServeMux()
	herobanner.NewHandler(testPool).Register(mux)
	bestsellers.NewHandler(testPool).Register(mux)
	deals.NewHandler(testPool).Register(mux)
	newreleases.NewHandler(testPool).Register(mux)
	return mux
}

func get(t *testing.T, mux *http.ServeMux, path string, dst any) int {
	t.Helper()
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	if rec.Code == http.StatusOK && dst != nil {
		if err := json.NewDecoder(rec.Body).Decode(dst); err != nil {
			t.Fatal(err)
		}
	}
	return rec.Code
}

// productRow is blocks.ProductRow with only the fields these tests check.
type productRow struct {
	Items []struct {
		Slug             string  `json:"slug"`
		ReleaseDate      *string `json:"releaseDate"`
		MinPriceCents    *int64  `json:"minPriceCents"`
		MinOldPriceCents *int64  `json:"minOldPriceCents"`
		BestOffer        *struct {
			ID    int64 `json:"id"`
			Stock int64 `json:"stock"`
		} `json:"bestOffer"`
	} `json:"items"`
	ViewAllURL string `json:"viewAllUrl"`
}

func TestProductRowBlocks(t *testing.T) {
	mux := server(t)

	for _, path := range []string{"/api/blocks/best-sellers", "/api/blocks/deals", "/api/blocks/new-releases"} {
		t.Run(path, func(t *testing.T) {
			var row productRow
			if code := get(t, mux, path+"?limit=4", &row); code != http.StatusOK {
				t.Fatalf("status %d, want 200", code)
			}
			if len(row.Items) != 4 {
				t.Errorf("got %d items, want the 4 asked for (the seed has plenty)", len(row.Items))
			}
			if row.ViewAllURL == "" {
				t.Error("viewAllUrl is empty")
			}
			for _, p := range row.Items {
				if p.MinPriceCents == nil {
					t.Errorf("%s is out of stock, blocks only show products that can be bought", p.Slug)
				}
				// The card's "Add to cart" button adds this offer.
				if p.BestOffer == nil || p.BestOffer.ID <= 0 || p.BestOffer.Stock <= 0 {
					t.Errorf("%s: bestOffer = %+v, want the cheapest offer with stock", p.Slug, p.BestOffer)
				}
			}

			if code := get(t, mux, path+"?limit=1000", nil); code != http.StatusBadRequest {
				t.Errorf("limit=1000: status %d, want 400", code)
			}
		})
	}
}

func TestDealsAreDiscountedBiggestFirst(t *testing.T) {
	mux := server(t)

	var row productRow
	get(t, mux, "/api/blocks/deals?limit=24", &row)
	if len(row.Items) == 0 {
		t.Fatal("no deals; the seed has discounted offers")
	}

	previous := 1.0
	for _, p := range row.Items {
		if p.MinOldPriceCents == nil {
			t.Fatalf("%s has no old price, so it isn't a deal", p.Slug)
		}
		discount := 1 - float64(*p.MinPriceCents)/float64(*p.MinOldPriceCents)
		if discount > previous {
			t.Errorf("%s (%.0f%% off) comes after a smaller discount (%.0f%%)", p.Slug, discount*100, previous*100)
		}
		previous = discount
	}
}

func TestNewReleasesAreNewestFirst(t *testing.T) {
	mux := server(t)

	var row productRow
	get(t, mux, "/api/blocks/new-releases?limit=24", &row)

	today := time.Now().Format(time.DateOnly)
	previous := "9999-12-31"
	for _, p := range row.Items {
		if p.ReleaseDate == nil {
			t.Fatalf("%s has no release date", p.Slug)
		}
		// YYYY-MM-DD strings compare in date order.
		if *p.ReleaseDate > today {
			t.Errorf("%s is not released yet (%s)", p.Slug, *p.ReleaseDate)
		}
		if *p.ReleaseDate > previous {
			t.Errorf("%s (%s) comes after a newer release (%s)", p.Slug, *p.ReleaseDate, previous)
		}
		previous = *p.ReleaseDate
	}
}

func TestHeroBannerListsActiveBannersInOrder(t *testing.T) {
	mux := server(t)
	ctx := context.Background()

	// Replace the seeded banners: inserted out of order, one inactive.
	if _, err := testPool.Exec(ctx, `DELETE FROM banners`); err != nil {
		t.Fatal(err)
	}
	_, err := testPool.Exec(ctx, `
		INSERT INTO banners (title, cta_label, link_url, position, active) VALUES
		('Second', 'Go', '/store', 2, true),
		('Hidden', 'Go', '/store', 0, false),
		('First',  'Go', '/store', 1, true)`)
	if err != nil {
		t.Fatal(err)
	}

	var res struct {
		Items []herobanner.Banner `json:"items"`
	}
	if code := get(t, mux, "/api/blocks/hero-banner", &res); code != http.StatusOK {
		t.Fatalf("status %d, want 200", code)
	}
	if len(res.Items) != 2 || res.Items[0].Title != "First" || res.Items[1].Title != "Second" {
		t.Errorf("banners = %+v, want First then Second", res.Items)
	}
}
