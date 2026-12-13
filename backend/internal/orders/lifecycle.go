package orders

// The order lifecycle. Each exported function here is one database transaction, so it either
// happens completely or not at all.
//
//	        CreatePendingOrder              FinalizeOrder
//	cart ───────────────────────► pending ─────────────────► paid         keys reserved → sold
//	                                 │
//	                                 │ ReleaseOrder
//	                                 ▼
//	                        cancelled / failed                             keys reserved → available
//
// A key is available, reserved (for one order item, until reserved_until) or sold. A reservation past
// reserved_until counts as available again (the sellable_keys view in migration 0004), so an abandoned
// checkout gives its keys back without any background job: the next checkout simply takes them.

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"marketplace/internal/catalog"
)

// CreatePendingOrder prices the cart from the database (never from the client), creates a pending
// order and reserves keys for every line, all in one transaction. If any line can't get enough keys,
// nothing is saved and the error is an *OutOfStockError: the buyer finds out before paying anything.
func (r *Repo) CreatePendingOrder(ctx context.Context, userID int64, items []CartItem) (PendingOrder, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return PendingOrder{}, fmt.Errorf("begin checkout: %w", err)
	}
	defer tx.Rollback(ctx) // undoes everything below unless Commit succeeds

	offers, err := offersForCheckout(ctx, tx, offerIDs(items))
	if err != nil {
		return PendingOrder{}, err
	}

	var order PendingOrder
	for _, item := range items {
		offer, ok := offers[item.OfferID]
		if !ok {
			return PendingOrder{}, ErrUnknownOffer
		}
		order.TotalCents += offer.PriceCents * int64(item.Quantity)
	}

	err = tx.QueryRow(ctx,
		`INSERT INTO orders (user_id, status, total_cents) VALUES ($1, 'pending', $2) RETURNING id`,
		userID, order.TotalCents,
	).Scan(&order.ID)
	if err != nil {
		return PendingOrder{}, fmt.Errorf("insert order: %w", err)
	}

	for _, item := range items {
		offer := offers[item.OfferID]

		var itemID int64
		err := tx.QueryRow(ctx, `
			INSERT INTO order_items (order_id, offer_id, unit_price_cents, quantity)
			VALUES ($1, $2, $3, $4) RETURNING id`,
			order.ID, offer.ID, offer.PriceCents, item.Quantity,
		).Scan(&itemID)
		if err != nil {
			return PendingOrder{}, fmt.Errorf("insert order item: %w", err)
		}

		reserved, err := reserveKeys(ctx, tx, offer.ID, itemID, item.Quantity)
		if err != nil {
			return PendingOrder{}, err
		}
		if reserved < item.Quantity {
			// Returning before Commit rolls back the order and every key reserved so far.
			return PendingOrder{}, &OutOfStockError{
				ProductName: offer.ProductName,
				SellerName:  offer.SellerName,
				Requested:   item.Quantity,
				Available:   reserved,
			}
		}

		order.Lines = append(order.Lines, PendingLine{
			ProductName:    offer.ProductName,
			Platform:       offer.Platform,
			Region:         offer.Region,
			SellerName:     offer.SellerName,
			UnitPriceCents: offer.PriceCents,
			Quantity:       item.Quantity,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return PendingOrder{}, fmt.Errorf("commit checkout: %w", err)
	}
	return order, nil
}

// FinalizeOrder delivers a paid order: its reserved keys become sold and the order becomes paid.
// Call it only once the payment is confirmed (Stripe says the session is paid).
//
// It is idempotent: the Stripe webhook and the buyer's return from Stripe both call it, possibly at the
// same moment. The first call locks the order row; a second call waits for that lock, then sees "paid"
// and returns without changing anything. It returns the order's status afterwards.
//
// If the reservation expired before the confirmation arrived, another checkout may have taken some of
// the keys. FinalizeOrder then reserves replacements from the same offer. If the offer has sold out in
// the meantime, nothing is delivered and the order becomes failed; the caller refunds the payment.
func (r *Repo) FinalizeOrder(ctx context.Context, orderID int64) (string, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return "", fmt.Errorf("begin finalize: %w", err)
	}
	defer tx.Rollback(ctx)

	status, err := lockOrder(ctx, tx, orderID)
	if err != nil {
		return "", err
	}
	if status == StatusPaid || status == StatusFailed {
		return status, nil // already finished: nothing to do
	}

	items, err := itemsToDeliver(ctx, tx, orderID)
	if err != nil {
		return "", err
	}

	delivered := true
	for _, item := range items {
		held, err := lockReservedKeys(ctx, tx, item.id)
		if err != nil {
			return "", err
		}
		if held < item.quantity {
			extra, err := reserveKeys(ctx, tx, item.offerID, item.id, item.quantity-held)
			if err != nil {
				return "", err
			}
			if held+extra < item.quantity {
				delivered = false
				break
			}
		}
	}

	if !delivered {
		if err := releaseKeys(ctx, tx, orderID); err != nil {
			return "", err
		}
		if err := setStatus(ctx, tx, orderID, StatusFailed); err != nil {
			return "", err
		}
		if err := tx.Commit(ctx); err != nil {
			return "", fmt.Errorf("commit failed order: %w", err)
		}
		return StatusFailed, nil
	}

	// Every key this order holds is locked by this transaction now, so nobody can take them away.
	_, err = tx.Exec(ctx, `
		UPDATE product_keys
		SET status = 'sold', reserved_until = NULL
		WHERE status = 'reserved'
		  AND order_item_id IN (SELECT id FROM order_items WHERE order_id = $1)`, orderID)
	if err != nil {
		return "", fmt.Errorf("mark keys sold: %w", err)
	}
	_, err = tx.Exec(ctx, `UPDATE orders SET status = 'paid', paid_at = now() WHERE id = $1`, orderID)
	if err != nil {
		return "", fmt.Errorf("mark order paid: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return "", fmt.Errorf("commit finalize: %w", err)
	}
	return StatusPaid, nil
}

// ReleaseOrder ends an unpaid order: its reserved keys go back on sale and the order gets newStatus
// (cancelled or failed). An order that isn't pending any more is left alone and its status returned,
// so a late "payment page expired" message can never undo a payment.
func (r *Repo) ReleaseOrder(ctx context.Context, orderID int64, newStatus string) (string, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return "", fmt.Errorf("begin release: %w", err)
	}
	defer tx.Rollback(ctx)

	status, err := lockOrder(ctx, tx, orderID)
	if err != nil {
		return "", err
	}
	if status != StatusPending {
		return status, nil
	}

	if err := releaseKeys(ctx, tx, orderID); err != nil {
		return "", err
	}
	if err := setStatus(ctx, tx, orderID, newStatus); err != nil {
		return "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return "", fmt.Errorf("commit release: %w", err)
	}
	return newStatus, nil
}

// reserveKeys reserves up to count sellable keys of an offer for an order item and returns how many it got.
//
// FOR UPDATE locks the chosen key rows until the transaction ends. SKIP LOCKED makes a concurrent
// checkout pass over rows another transaction has already locked instead of waiting for them. Together:
// two buyers can never reserve the same key, and the loser of a race for the last key gets fewer keys
// than it asked for (→ out of stock) right away instead of blocking.
func reserveKeys(ctx context.Context, tx pgx.Tx, offerID, orderItemID int64, count int) (int, error) {
	tag, err := tx.Exec(ctx, `
		WITH picked AS (
			SELECT id
			FROM sellable_keys
			WHERE offer_id = $1
			ORDER BY id
			LIMIT $3
			FOR UPDATE SKIP LOCKED
		)
		UPDATE product_keys k
		SET status = 'reserved',
		    order_item_id = $2,
		    reserved_until = now() + make_interval(secs => $4)
		FROM picked
		WHERE k.id = picked.id`,
		offerID, orderItemID, count, reservationTTL.Seconds())
	if err != nil {
		return 0, fmt.Errorf("reserve keys: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// lockReservedKeys locks the keys still reserved for an order item and returns how many there are.
// An expired reservation still counts if nobody has taken the key yet. If another checkout is taking
// one at this moment, this waits for it and then no longer counts that key, so the number is exact.
func lockReservedKeys(ctx context.Context, tx pgx.Tx, orderItemID int64) (int, error) {
	var held int
	err := tx.QueryRow(ctx, `
		SELECT count(*) FROM (
			SELECT id FROM product_keys
			WHERE order_item_id = $1 AND status = 'reserved'
			FOR UPDATE
		) held`, orderItemID).Scan(&held)
	if err != nil {
		return 0, fmt.Errorf("lock reserved keys: %w", err)
	}
	return held, nil
}

// releaseKeys puts the keys an order still holds back on sale. Keys another checkout has already taken
// point at that checkout's order item now, so they aren't touched.
func releaseKeys(ctx context.Context, tx pgx.Tx, orderID int64) error {
	_, err := tx.Exec(ctx, `
		UPDATE product_keys
		SET status = 'available', order_item_id = NULL, reserved_until = NULL
		WHERE status = 'reserved'
		  AND order_item_id IN (SELECT id FROM order_items WHERE order_id = $1)`, orderID)
	if err != nil {
		return fmt.Errorf("release keys: %w", err)
	}
	return nil
}

// lockOrder returns an order's status and locks its row until the transaction ends, so the lifecycle
// steps for one order (finalize, release) run one after another, never at the same time.
func lockOrder(ctx context.Context, tx pgx.Tx, orderID int64) (string, error) {
	var status string
	err := tx.QueryRow(ctx, `SELECT status FROM orders WHERE id = $1 FOR UPDATE`, orderID).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("lock order: %w", err)
	}
	return status, nil
}

func setStatus(ctx context.Context, tx pgx.Tx, orderID int64, status string) error {
	if _, err := tx.Exec(ctx, `UPDATE orders SET status = $2 WHERE id = $1`, orderID, status); err != nil {
		return fmt.Errorf("set order status: %w", err)
	}
	return nil
}

// checkoutOffer is an offer with what checkout needs: its current price and names for messages.
type checkoutOffer struct {
	ID          int64
	PriceCents  int64
	ProductName string
	Platform    string // label
	Region      string // label
	SellerName  string
}

// offersForCheckout loads the given offers, keyed by id. Missing ids are simply absent from the map.
func offersForCheckout(ctx context.Context, tx pgx.Tx, ids []int64) (map[int64]checkoutOffer, error) {
	rows, err := tx.Query(ctx, `
		SELECT o.id, o.price_cents, p.name, p.platform, p.region, s.name
		FROM offers o
		JOIN products p ON p.id = o.product_id
		JOIN sellers s  ON s.id = o.seller_id
		WHERE o.id = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("load offers: %w", err)
	}
	defer rows.Close()

	offers := map[int64]checkoutOffer{}
	for rows.Next() {
		var o checkoutOffer
		var platform, region string
		if err := rows.Scan(&o.ID, &o.PriceCents, &o.ProductName, &platform, &region, &o.SellerName); err != nil {
			return nil, fmt.Errorf("scan offer: %w", err)
		}
		o.Platform = catalog.PlatformOption(platform).Label
		o.Region = catalog.RegionOption(region).Label
		offers[o.ID] = o
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate offers: %w", err)
	}
	return offers, nil
}

// deliveryItem is an order item as FinalizeOrder sees it.
type deliveryItem struct {
	id       int64
	offerID  int64
	quantity int
}

// itemsToDeliver reads all of an order's items. All rows are read before the caller sends its next
// query: a connection (and so a transaction) can only run one query at a time.
func itemsToDeliver(ctx context.Context, tx pgx.Tx, orderID int64) ([]deliveryItem, error) {
	rows, err := tx.Query(ctx,
		`SELECT id, offer_id, quantity FROM order_items WHERE order_id = $1 ORDER BY id`, orderID)
	if err != nil {
		return nil, fmt.Errorf("load order items: %w", err)
	}
	defer rows.Close()

	items := []deliveryItem{}
	for rows.Next() {
		var item deliveryItem
		if err := rows.Scan(&item.id, &item.offerID, &item.quantity); err != nil {
			return nil, fmt.Errorf("scan order item: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate order items: %w", err)
	}
	return items, nil
}
