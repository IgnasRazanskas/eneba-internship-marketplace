package homepage

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/testdb"
)

var (
	testPool  *pgxpool.Pool
	testDBErr error
)

// TestMain creates one throwaway database for the package and drops it after all tests ran.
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

// blockRow is a homepage_blocks row to insert.
type blockRow struct {
	position int
	typ      string
	title    string
	config   string
	enabled  bool
}

// setBlocks replaces the whole homepage layout (including the seeded one) with rows, inserted in the
// given order, and returns their ids in that order. Skips the test when there is no database.
func setBlocks(t *testing.T, rows []blockRow) []int64 {
	t.Helper()
	if testPool == nil {
		t.Skipf("no test database: %v", testDBErr)
	}
	ctx := context.Background()

	if _, err := testPool.Exec(ctx, `DELETE FROM homepage_blocks`); err != nil {
		t.Fatal(err)
	}
	ids := make([]int64, len(rows))
	for i, row := range rows {
		err := testPool.QueryRow(ctx, `
			INSERT INTO homepage_blocks (position, type, title, config, enabled)
			VALUES ($1, $2, $3, $4, $5)
			RETURNING id`,
			row.position, row.typ, row.title, row.config, row.enabled).Scan(&ids[i])
		if err != nil {
			t.Fatal(err)
		}
	}
	return ids
}

// getHomepage calls GET /api/homepage through the real route and decodes the answer.
func getHomepage(t *testing.T) []Block {
	t.Helper()
	mux := http.NewServeMux()
	NewHandler(testPool).Register(mux)

	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/homepage", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, want 200: %s", rec.Code, rec.Body)
	}

	var res struct {
		Blocks []Block `json:"blocks"`
	}
	if err := json.NewDecoder(rec.Body).Decode(&res); err != nil {
		t.Fatal(err)
	}
	if res.Blocks == nil {
		t.Fatal(`"blocks" is null or missing, want an array`)
	}
	return res.Blocks
}

func typesOf(blocks []Block) []string {
	types := make([]string, len(blocks))
	for i, b := range blocks {
		types[i] = b.Type
	}
	return types
}

func TestHomepageOrdersBlocksByPosition(t *testing.T) {
	// Inserted out of order: the id order differs from the position order.
	setBlocks(t, []blockRow{
		{position: 30, typ: "deals", title: "Hot deals", config: `{"limit": 5}`, enabled: true},
		{position: 10, typ: "hero_banner", config: `{}`, enabled: true},
		{position: 20, typ: "best_sellers", title: "Best sellers", config: `{}`, enabled: true},
	})

	got := typesOf(getHomepage(t))
	want := []string{"hero_banner", "best_sellers", "deals"}
	if !slices.Equal(got, want) {
		t.Errorf("block types = %v, want %v", got, want)
	}
}

func TestHomepageBreaksPositionTiesByID(t *testing.T) {
	ids := setBlocks(t, []blockRow{
		{position: 1, typ: "best_sellers", config: `{}`, enabled: true},
		{position: 1, typ: "deals", config: `{}`, enabled: true},
	})

	// Asked several times, the answer must not change: the first inserted block comes first.
	for range 3 {
		blocks := getHomepage(t)
		if len(blocks) != 2 || blocks[0].ID != ids[0] || blocks[1].ID != ids[1] {
			t.Fatalf("blocks = %+v, want ids %v in that order", blocks, ids)
		}
	}
}

func TestHomepageExcludesDisabledBlocks(t *testing.T) {
	setBlocks(t, []blockRow{
		{position: 1, typ: "hero_banner", config: `{}`, enabled: true},
		{position: 2, typ: "best_sellers", config: `{}`, enabled: false},
		{position: 3, typ: "deals", config: `{}`, enabled: true},
		{position: 4, typ: "new_releases", config: `{}`, enabled: false},
	})

	got := typesOf(getHomepage(t))
	want := []string{"hero_banner", "deals"}
	if !slices.Equal(got, want) {
		t.Errorf("block types = %v, want %v (disabled ones left out)", got, want)
	}
}

func TestHomepageReturnsBlockFields(t *testing.T) {
	ids := setBlocks(t, []blockRow{
		{position: 1, typ: "deals", title: "Hot deals", config: `{"limit": 5}`, enabled: true},
	})

	blocks := getHomepage(t)
	if len(blocks) != 1 {
		t.Fatalf("got %d blocks, want 1", len(blocks))
	}
	b := blocks[0]
	if b.ID != ids[0] || b.Type != "deals" || b.Title != "Hot deals" {
		t.Errorf("block = %+v, want id %d, type deals, title Hot deals", b, ids[0])
	}

	var config struct {
		Limit int `json:"limit"`
	}
	if err := json.Unmarshal(b.Config, &config); err != nil || config.Limit != 5 {
		t.Errorf("config = %s, want {\"limit\": 5}", b.Config)
	}
}

func TestHomepageWithNoEnabledBlocks(t *testing.T) {
	setBlocks(t, []blockRow{
		{position: 1, typ: "hero_banner", config: `{}`, enabled: false},
	})

	if blocks := getHomepage(t); len(blocks) != 0 {
		t.Errorf("blocks = %+v, want an empty array", blocks)
	}
}
