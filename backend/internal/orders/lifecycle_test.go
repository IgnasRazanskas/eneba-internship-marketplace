package orders

// Database tests for the order lifecycle. They run against a throwaway Postgres database
// (internal/testdb) and are skipped when no database is reachable: start one with `docker compose up -d`.

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/testdb"
)

var (
	testPool  *pgxpool.Pool
	testDBErr error // why there is no test database, if there isn't
)

// TestMain runs once around all tests of this package, like a class fixture in xUnit:
// create the database, run every test, drop the database.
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

// testRepo returns a Repo on the test database, or skips the test when there is none.
func testRepo(t *testing.T) *Repo {
	t.Helper()
	if testPool == nil {
		t.Skipf("no test database: %v", testDBErr)
	}
	return NewRepo(testPool)
}

// fixtureSeq makes every fixture name unique, so tests never share rows.
var fixtureSeq atomic.Int64

func newUser(t *testing.T) int64 {
	t.Helper()
	var id int64
	email := fmt.Sprintf("buyer%d@test.example", fixtureSeq.Add(1))
	// '!' is not a bcrypt hash, so this account can't sign in; these tests don't need it to.
	err := testPool.QueryRow(context.Background(),
		`INSERT INTO users (email, password_hash) VALUES ($1, '!') RETURNING id`, email).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

// newOffer creates a product sold by one seller at priceCents, with the given number of available keys.
func newOffer(t *testing.T, priceCents int64, keys int) int64 {
	t.Helper()
	ctx := context.Background()
	n := fixtureSeq.Add(1)

	var productID, sellerID, offerID int64
	err := testPool.QueryRow(ctx, `
		INSERT INTO products (slug, name, platform, region, type)
		VALUES ($1, $2, 'steam', 'global', 'game') RETURNING id`,
		fmt.Sprintf("test-product-%d", n), fmt.Sprintf("Test Product %d", n)).Scan(&productID)
	if err != nil {
		t.Fatal(err)
	}
	err = testPool.QueryRow(ctx, `INSERT INTO sellers (name, rating) VALUES ($1, 99) RETURNING id`,
		fmt.Sprintf("Test Seller %d", n)).Scan(&sellerID)
	if err != nil {
		t.Fatal(err)
	}
	err = testPool.QueryRow(ctx, `
		INSERT INTO offers (product_id, seller_id, price_cents) VALUES ($1, $2, $3) RETURNING id`,
		productID, sellerID, priceCents).Scan(&offerID)
	if err != nil {
		t.Fatal(err)
	}
	addKeys(t, offerID, keys)
	return offerID
}

func addKeys(t *testing.T, offerID int64, count int) {
	t.Helper()
	_, err := testPool.Exec(context.Background(), `
		INSERT INTO product_keys (offer_id, code)
		SELECT $1, $2 || '-' || n FROM generate_series(1, $3) n`,
		offerID, fmt.Sprintf("KEY-%d", fixtureSeq.Add(1)), count)
	if err != nil {
		t.Fatal(err)
	}
}

// keyStatuses counts an offer's keys by status, e.g. {"available": 1, "reserved": 2}.
func keyStatuses(t *testing.T, offerID int64) map[string]int {
	t.Helper()
	rows, err := testPool.Query(context.Background(),
		`SELECT status, count(*) FROM product_keys WHERE offer_id = $1 GROUP BY status`, offerID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	counts := map[string]int{}
	for rows.Next() {
		var status string
		var n int
		if err := rows.Scan(&status, &n); err != nil {
			t.Fatal(err)
		}
		counts[status] = n
	}
	return counts
}

func sellable(t *testing.T, offerID int64) int {
	t.Helper()
	var n int
	err := testPool.QueryRow(context.Background(),
		`SELECT count(*) FROM sellable_keys WHERE offer_id = $1`, offerID).Scan(&n)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func orderStatus(t *testing.T, orderID int64) string {
	t.Helper()
	var status string
	err := testPool.QueryRow(context.Background(), `SELECT status FROM orders WHERE id = $1`, orderID).Scan(&status)
	if err != nil {
		t.Fatal(err)
	}
	return status
}

func countOrders(t *testing.T, userID int64) int {
	t.Helper()
	var n int
	err := testPool.QueryRow(context.Background(), `SELECT count(*) FROM orders WHERE user_id = $1`, userID).Scan(&n)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

// expireReservation moves an order's reservations into the past, as if the buyer had walked away.
func expireReservation(t *testing.T, orderID int64) {
	t.Helper()
	_, err := testPool.Exec(context.Background(), `
		UPDATE product_keys SET reserved_until = now() - interval '1 minute'
		WHERE status = 'reserved'
		  AND order_item_id IN (SELECT id FROM order_items WHERE order_id = $1)`, orderID)
	if err != nil {
		t.Fatal(err)
	}
}

// keysOfOrder returns the codes attached to an order (reserved or sold), sorted.
func keysOfOrder(t *testing.T, orderID int64) []string {
	t.Helper()
	rows, err := testPool.Query(context.Background(), `
		SELECT code FROM product_keys
		WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = $1)
		ORDER BY code`, orderID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	codes := []string{}
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			t.Fatal(err)
		}
		codes = append(codes, code)
	}
	return codes
}

func mustCheckout(t *testing.T, repo *Repo, userID, offerID int64, quantity int) PendingOrder {
	t.Helper()
	order, err := repo.CreatePendingOrder(context.Background(), userID, []CartItem{{OfferID: offerID, Quantity: quantity}})
	if err != nil {
		t.Fatalf("CreatePendingOrder: %v", err)
	}
	return order
}

func TestCheckoutReservesKeysAndPricesOnTheServer(t *testing.T) {
	repo := testRepo(t)
	offer := newOffer(t, 1500, 3)
	user := newUser(t)

	order := mustCheckout(t, repo, user, offer, 2)

	if order.TotalCents != 3000 || order.Lines[0].UnitPriceCents != 1500 {
		t.Errorf("total %d, unit price %d; want 3000, 1500", order.TotalCents, order.Lines[0].UnitPriceCents)
	}
	if got := orderStatus(t, order.ID); got != StatusPending {
		t.Errorf("status = %s, want pending", got)
	}
	if got := keyStatuses(t, offer); got["reserved"] != 2 || got["available"] != 1 {
		t.Errorf("keys = %v, want 2 reserved, 1 available", got)
	}
	if got := sellable(t, offer); got != 1 {
		t.Errorf("sellable = %d, want 1: reserved keys are not for sale", got)
	}
}

func TestCheckoutOutOfStock(t *testing.T) {
	repo := testRepo(t)
	ctx := context.Background()

	t.Run("not enough keys", func(t *testing.T) {
		offer := newOffer(t, 1000, 2)
		user := newUser(t)

		_, err := repo.CreatePendingOrder(ctx, user, []CartItem{{OfferID: offer, Quantity: 3}})

		var outOfStock *OutOfStockError
		if !errors.As(err, &outOfStock) {
			t.Fatalf("error = %v, want *OutOfStockError", err)
		}
		if outOfStock.Requested != 3 || outOfStock.Available != 2 {
			t.Errorf("error = %+v, want requested 3, available 2", outOfStock)
		}
		if n := countOrders(t, user); n != 0 {
			t.Errorf("%d orders saved, want none", n)
		}
		if got := keyStatuses(t, offer); got["available"] != 2 {
			t.Errorf("keys = %v, want both still available", got)
		}
	})

	t.Run("one line short rolls back the whole cart", func(t *testing.T) {
		plenty := newOffer(t, 1000, 5)
		scarce := newOffer(t, 2000, 1)
		user := newUser(t)

		_, err := repo.CreatePendingOrder(ctx, user, []CartItem{
			{OfferID: plenty, Quantity: 2}, // reserved first...
			{OfferID: scarce, Quantity: 2}, // ...then this fails, and the first reservation is undone too
		})

		var outOfStock *OutOfStockError
		if !errors.As(err, &outOfStock) {
			t.Fatalf("error = %v, want *OutOfStockError", err)
		}
		if got := keyStatuses(t, plenty); got["available"] != 5 {
			t.Errorf("keys of the first line = %v, want all 5 available", got)
		}
		if n := countOrders(t, user); n != 0 {
			t.Errorf("%d orders saved, want none", n)
		}
	})

	t.Run("offer that doesn't exist", func(t *testing.T) {
		_, err := repo.CreatePendingOrder(ctx, newUser(t), []CartItem{{OfferID: 999_999_999, Quantity: 1}})
		if !errors.Is(err, ErrUnknownOffer) {
			t.Errorf("error = %v, want ErrUnknownOffer", err)
		}
	})
}

// Two buyers try to buy the last key at the same moment: exactly one gets it, the other is told it's
// out of stock. Repeated, because a single run might not overlap.
func TestConcurrentCheckoutForTheLastKey(t *testing.T) {
	repo := testRepo(t)
	ctx := context.Background()

	for round := 0; round < 25; round++ {
		offer := newOffer(t, 1000, 1)
		buyers := []int64{newUser(t), newUser(t)}

		errs := make([]error, len(buyers))
		start := make(chan struct{}) // closing it releases every goroutine at once
		var wg sync.WaitGroup
		for i, buyer := range buyers {
			wg.Add(1)
			go func() {
				defer wg.Done()
				<-start
				_, errs[i] = repo.CreatePendingOrder(ctx, buyer, []CartItem{{OfferID: offer, Quantity: 1}})
			}()
		}
		close(start)
		wg.Wait()

		won, lost := 0, 0
		for _, err := range errs {
			var outOfStock *OutOfStockError
			switch {
			case err == nil:
				won++
			case errors.As(err, &outOfStock):
				lost++
			default:
				t.Fatalf("round %d: unexpected error %v", round, err)
			}
		}
		if won != 1 || lost != 1 {
			t.Fatalf("round %d: %d buyers got the key, %d were told out of stock; want 1 and 1", round, won, lost)
		}
		if got := keyStatuses(t, offer); got["reserved"] != 1 || len(got) != 1 {
			t.Fatalf("round %d: keys = %v, want the one key reserved", round, got)
		}
	}
}

func TestFinalizeOrderIsIdempotent(t *testing.T) {
	repo := testRepo(t)
	ctx := context.Background()

	t.Run("called twice", func(t *testing.T) {
		offer := newOffer(t, 1000, 3)
		order := mustCheckout(t, repo, newUser(t), offer, 2)

		status, err := repo.FinalizeOrder(ctx, order.ID)
		if err != nil || status != StatusPaid {
			t.Fatalf("first FinalizeOrder = %s, %v; want paid", status, err)
		}
		var paidAt time.Time
		testPool.QueryRow(ctx, `SELECT paid_at FROM orders WHERE id = $1`, order.ID).Scan(&paidAt)
		keys := keysOfOrder(t, order.ID)

		status, err = repo.FinalizeOrder(ctx, order.ID)
		if err != nil || status != StatusPaid {
			t.Fatalf("second FinalizeOrder = %s, %v; want paid", status, err)
		}

		var paidAtAfter time.Time
		testPool.QueryRow(ctx, `SELECT paid_at FROM orders WHERE id = $1`, order.ID).Scan(&paidAtAfter)
		if !paidAtAfter.Equal(paidAt) {
			t.Errorf("paid_at changed from %v to %v", paidAt, paidAtAfter)
		}
		if after := keysOfOrder(t, order.ID); fmt.Sprint(after) != fmt.Sprint(keys) {
			t.Errorf("keys changed from %v to %v", keys, after)
		}
		if got := keyStatuses(t, offer); got["sold"] != 2 || got["available"] != 1 {
			t.Errorf("keys = %v, want 2 sold, 1 available", got)
		}
	})

	t.Run("called at the same moment (webhook and success page)", func(t *testing.T) {
		offer := newOffer(t, 1000, 3)
		order := mustCheckout(t, repo, newUser(t), offer, 2)

		const callers = 5
		statuses := make([]string, callers)
		errs := make([]error, callers)
		start := make(chan struct{})
		var wg sync.WaitGroup
		for i := 0; i < callers; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				<-start
				statuses[i], errs[i] = repo.FinalizeOrder(ctx, order.ID)
			}()
		}
		close(start)
		wg.Wait()

		for i := range statuses {
			if errs[i] != nil || statuses[i] != StatusPaid {
				t.Errorf("caller %d: %s, %v; want paid", i, statuses[i], errs[i])
			}
		}
		if got := keyStatuses(t, offer); got["sold"] != 2 || got["available"] != 1 {
			t.Errorf("keys = %v, want exactly 2 sold", got)
		}
	})
}

// "Expired reservations count as available again": no cron job, the next checkout just takes them.
func TestExpiredReservation(t *testing.T) {
	repo := testRepo(t)
	ctx := context.Background()

	t.Run("is sold to the next buyer", func(t *testing.T) {
		offer := newOffer(t, 1000, 1)
		first := mustCheckout(t, repo, newUser(t), offer, 1)

		_, err := repo.CreatePendingOrder(ctx, newUser(t), []CartItem{{OfferID: offer, Quantity: 1}})
		var outOfStock *OutOfStockError
		if !errors.As(err, &outOfStock) {
			t.Fatalf("while reserved: error = %v, want out of stock", err)
		}

		expireReservation(t, first.ID)
		if got := sellable(t, offer); got != 1 {
			t.Errorf("sellable after expiry = %d, want 1", got)
		}
		mustCheckout(t, repo, newUser(t), offer, 1) // succeeds now
	})

	t.Run("still delivers if nobody took the keys", func(t *testing.T) {
		offer := newOffer(t, 1000, 1)
		order := mustCheckout(t, repo, newUser(t), offer, 1)
		expireReservation(t, order.ID)

		status, err := repo.FinalizeOrder(ctx, order.ID)
		if err != nil || status != StatusPaid {
			t.Errorf("FinalizeOrder = %s, %v; want paid", status, err)
		}
	})

	t.Run("late payment gets replacement keys", func(t *testing.T) {
		offer := newOffer(t, 1000, 1)
		late := mustCheckout(t, repo, newUser(t), offer, 1)
		expireReservation(t, late.ID)
		next := mustCheckout(t, repo, newUser(t), offer, 1) // takes the expired key
		addKeys(t, offer, 1)                                // the seller restocks

		status, err := repo.FinalizeOrder(ctx, late.ID)
		if err != nil || status != StatusPaid {
			t.Fatalf("FinalizeOrder = %s, %v; want paid", status, err)
		}
		lateKeys, nextKeys := keysOfOrder(t, late.ID), keysOfOrder(t, next.ID)
		if len(lateKeys) != 1 || len(nextKeys) != 1 || lateKeys[0] == nextKeys[0] {
			t.Errorf("late order keys %v, next order keys %v: want one different key each", lateKeys, nextKeys)
		}
	})

	t.Run("late payment fails cleanly when sold out", func(t *testing.T) {
		offer := newOffer(t, 1000, 1)
		late := mustCheckout(t, repo, newUser(t), offer, 1)
		expireReservation(t, late.ID)
		next := mustCheckout(t, repo, newUser(t), offer, 1)

		status, err := repo.FinalizeOrder(ctx, late.ID)
		if err != nil || status != StatusFailed {
			t.Fatalf("FinalizeOrder = %s, %v; want failed (the caller refunds)", status, err)
		}
		if got := keysOfOrder(t, next.ID); len(got) != 1 {
			t.Errorf("the other buyer's key was taken away: %v", got)
		}
		// Idempotent here too: calling again doesn't retry the delivery.
		if status, _ := repo.FinalizeOrder(ctx, late.ID); status != StatusFailed {
			t.Errorf("second FinalizeOrder = %s, want failed", status)
		}
	})
}

func TestReleaseOrder(t *testing.T) {
	repo := testRepo(t)
	ctx := context.Background()

	t.Run("cancelled checkout puts keys back on sale", func(t *testing.T) {
		offer := newOffer(t, 1000, 2)
		order := mustCheckout(t, repo, newUser(t), offer, 2)

		status, err := repo.ReleaseOrder(ctx, order.ID, StatusCancelled)
		if err != nil || status != StatusCancelled {
			t.Fatalf("ReleaseOrder = %s, %v; want cancelled", status, err)
		}
		if got := keyStatuses(t, offer); got["available"] != 2 || len(got) != 1 {
			t.Errorf("keys = %v, want both available", got)
		}
	})

	t.Run("a paid order is never released", func(t *testing.T) {
		offer := newOffer(t, 1000, 1)
		order := mustCheckout(t, repo, newUser(t), offer, 1)
		if _, err := repo.FinalizeOrder(ctx, order.ID); err != nil {
			t.Fatal(err)
		}

		// e.g. a late "payment page expired" message
		status, err := repo.ReleaseOrder(ctx, order.ID, StatusCancelled)
		if err != nil || status != StatusPaid {
			t.Fatalf("ReleaseOrder = %s, %v; want paid (unchanged)", status, err)
		}
		if got := keyStatuses(t, offer); got["sold"] != 1 {
			t.Errorf("keys = %v, want the key still sold", got)
		}
	})
}
