package orders

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/catalog"
)

// Repo runs the SQL for carts and orders. The transactions that move an order through its
// lifecycle are in lifecycle.go; this file holds the reads and small updates.
type Repo struct {
	db *pgxpool.Pool
}

func NewRepo(db *pgxpool.Pool) *Repo {
	return &Repo{db: db}
}

// historyLimit caps the order history. Plenty for this shop; a real one would page it.
const historyLimit = 50

// Quote prices a (normalized) cart with current prices and stock. Offers that no longer exist are
// listed in UnavailableOfferIDs instead of failing the whole cart.
func (r *Repo) Quote(ctx context.Context, items []CartItem) (Quote, error) {
	rows, err := r.db.Query(ctx, `
		SELECT o.id, o.price_cents, o.old_price_cents,
		       (SELECT count(*) FROM sellable_keys k WHERE k.offer_id = o.id) AS stock,
		       p.slug, p.name, p.platform, p.region, p.cover_url,
		       s.id, s.name, s.rating::float8
		FROM offers o
		JOIN products p ON p.id = o.product_id
		JOIN sellers s  ON s.id = o.seller_id
		WHERE o.id = ANY($1)`, offerIDs(items))
	if err != nil {
		return Quote{}, fmt.Errorf("quote cart: %w", err)
	}
	defer rows.Close()

	found := map[int64]CartLine{}
	for rows.Next() {
		var line CartLine
		var platform, region string
		err := rows.Scan(&line.OfferID, &line.UnitPriceCents, &line.OldPriceCents, &line.Stock,
			&line.Product.Slug, &line.Product.Name, &platform, &region, &line.Product.CoverURL,
			&line.Seller.ID, &line.Seller.Name, &line.Seller.Rating)
		if err != nil {
			return Quote{}, fmt.Errorf("scan cart line: %w", err)
		}
		line.Product.Platform = catalog.PlatformOption(platform)
		line.Product.Region = catalog.RegionOption(region)
		found[line.OfferID] = line
	}
	if err := rows.Err(); err != nil {
		return Quote{}, fmt.Errorf("iterate cart lines: %w", err)
	}

	quote := Quote{Lines: []CartLine{}, UnavailableOfferIDs: []int64{}}
	for _, item := range items { // keep the cart's order, not the database's
		line, ok := found[item.OfferID]
		if !ok {
			quote.UnavailableOfferIDs = append(quote.UnavailableOfferIDs, item.OfferID)
			continue
		}
		line.Quantity = item.Quantity
		line.LineTotalCents = line.UnitPriceCents * int64(item.Quantity)
		quote.Lines = append(quote.Lines, line)
		quote.ItemCount += item.Quantity
		quote.TotalCents += line.LineTotalCents
	}
	return quote, nil
}

// ListOrders returns a user's orders, newest first, without keys.
func (r *Repo) ListOrders(ctx context.Context, userID int64) ([]Order, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, status, total_cents, created_at, paid_at
		FROM orders
		WHERE user_id = $1
		ORDER BY created_at DESC, id DESC
		LIMIT $2`, userID, historyLimit)
	if err != nil {
		return nil, fmt.Errorf("list orders: %w", err)
	}
	defer rows.Close()

	orders := []Order{}
	for rows.Next() {
		var o Order
		var status string
		if err := rows.Scan(&o.ID, &status, &o.TotalCents, &o.CreatedAt, &o.PaidAt); err != nil {
			return nil, fmt.Errorf("scan order: %w", err)
		}
		o.Status = statusOption(status)
		orders = append(orders, o)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate orders: %w", err)
	}

	if err := r.attachItems(ctx, orders, false); err != nil {
		return nil, err
	}
	return orders, nil
}

// OrderForUser returns one order with its items and delivered keys. The user id is part of the
// WHERE clause, so someone else's order is ErrNotFound, exactly like an order that doesn't exist.
func (r *Repo) OrderForUser(ctx context.Context, orderID, userID int64) (Order, error) {
	var o Order
	var status string
	err := r.db.QueryRow(ctx, `
		SELECT id, status, total_cents, created_at, paid_at, checkout_url
		FROM orders
		WHERE id = $1 AND user_id = $2`, orderID, userID,
	).Scan(&o.ID, &status, &o.TotalCents, &o.CreatedAt, &o.PaidAt, &o.CheckoutURL)
	if errors.Is(err, pgx.ErrNoRows) {
		return Order{}, ErrNotFound
	}
	if err != nil {
		return Order{}, fmt.Errorf("get order: %w", err)
	}
	o.Status = statusOption(status)
	if status != StatusPending {
		o.CheckoutURL = nil // the payment page is only worth offering while the order waits for payment
	}

	orders := []Order{o}
	if err := r.attachItems(ctx, orders, true); err != nil {
		return Order{}, err
	}
	return orders[0], nil
}

// attachItems loads the items of the given orders (and, with withKeys, their sold keys) in one query each.
func (r *Repo) attachItems(ctx context.Context, orders []Order, withKeys bool) error {
	if len(orders) == 0 {
		return nil
	}
	orderIDs := make([]int64, len(orders))
	byOrder := map[int64]*Order{}
	for i := range orders {
		orderIDs[i] = orders[i].ID
		orders[i].Items = []OrderItem{}
		byOrder[orders[i].ID] = &orders[i] // a pointer into the slice, so appends below change orders[i]
	}

	rows, err := r.db.Query(ctx, `
		SELECT oi.order_id, oi.id, oi.unit_price_cents, oi.quantity,
		       p.slug, p.name, p.platform, p.region, p.cover_url,
		       s.id, s.name, s.rating::float8
		FROM order_items oi
		JOIN offers o   ON o.id = oi.offer_id
		JOIN products p ON p.id = o.product_id
		JOIN sellers s  ON s.id = o.seller_id
		WHERE oi.order_id = ANY($1)
		ORDER BY oi.order_id, oi.id`, orderIDs)
	if err != nil {
		return fmt.Errorf("load order items: %w", err)
	}
	defer rows.Close()

	itemByID := map[int64]*OrderItem{}
	var itemIDs []int64
	for rows.Next() {
		var orderID int64
		var item OrderItem
		var platform, region string
		err := rows.Scan(&orderID, &item.ID, &item.UnitPriceCents, &item.Quantity,
			&item.Product.Slug, &item.Product.Name, &platform, &region, &item.Product.CoverURL,
			&item.Seller.ID, &item.Seller.Name, &item.Seller.Rating)
		if err != nil {
			return fmt.Errorf("scan order item: %w", err)
		}
		item.Product.Platform = catalog.PlatformOption(platform)
		item.Product.Region = catalog.RegionOption(region)
		if withKeys {
			item.Keys = []string{} // [] rather than null: "no keys yet"
		}

		order := byOrder[orderID]
		order.Items = append(order.Items, item)
		itemIDs = append(itemIDs, item.ID)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate order items: %w", err)
	}
	if !withKeys {
		return nil
	}

	// Pointers to the items are taken only now: appending above may have moved them in memory.
	for i := range orders {
		for j := range orders[i].Items {
			itemByID[orders[i].Items[j].ID] = &orders[i].Items[j]
		}
	}
	return r.attachKeys(ctx, itemIDs, itemByID)
}

// attachKeys adds the sold keys of the given order items. Reserved keys are never shown: until the
// payment is confirmed the buyer doesn't own them.
func (r *Repo) attachKeys(ctx context.Context, itemIDs []int64, itemByID map[int64]*OrderItem) error {
	rows, err := r.db.Query(ctx, `
		SELECT order_item_id, code
		FROM product_keys
		WHERE status = 'sold' AND order_item_id = ANY($1)
		ORDER BY id`, itemIDs)
	if err != nil {
		return fmt.Errorf("load keys: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var itemID int64
		var code string
		if err := rows.Scan(&itemID, &code); err != nil {
			return fmt.Errorf("scan key: %w", err)
		}
		item := itemByID[itemID]
		item.Keys = append(item.Keys, code)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate keys: %w", err)
	}
	return nil
}

// orderRefColumns are selected in the order scanOrderRef expects.
const orderRefColumns = `id, user_id, status, total_cents, COALESCE(stripe_session_id, '')`

func scanOrderRef(row pgx.Row) (orderRef, error) {
	var o orderRef
	err := row.Scan(&o.ID, &o.UserID, &o.Status, &o.TotalCents, &o.SessionID)
	if errors.Is(err, pgx.ErrNoRows) {
		return orderRef{}, ErrNotFound
	}
	if err != nil {
		return orderRef{}, fmt.Errorf("get order: %w", err)
	}
	return o, nil
}

// orderRefForUser finds one of the user's orders (ErrNotFound for anyone else's).
func (r *Repo) orderRefForUser(ctx context.Context, orderID, userID int64) (orderRef, error) {
	return scanOrderRef(r.db.QueryRow(ctx,
		`SELECT `+orderRefColumns+` FROM orders WHERE id = $1 AND user_id = $2`, orderID, userID))
}

// orderRefBySession finds the order a Stripe Checkout session pays for.
func (r *Repo) orderRefBySession(ctx context.Context, sessionID string) (orderRef, error) {
	return scanOrderRef(r.db.QueryRow(ctx,
		`SELECT `+orderRefColumns+` FROM orders WHERE stripe_session_id = $1`, sessionID))
}

// pendingOrdersWithSession lists a user's orders that wait for payment on a Stripe page.
func (r *Repo) pendingOrdersWithSession(ctx context.Context, userID int64) ([]orderRef, error) {
	rows, err := r.db.Query(ctx, `
		SELECT `+orderRefColumns+`
		FROM orders
		WHERE user_id = $1 AND status = 'pending' AND stripe_session_id IS NOT NULL
		ORDER BY id`, userID)
	if err != nil {
		return nil, fmt.Errorf("list pending orders: %w", err)
	}
	defer rows.Close()

	refs := []orderRef{}
	for rows.Next() {
		ref, err := scanOrderRef(rows)
		if err != nil {
			return nil, err
		}
		refs = append(refs, ref)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate pending orders: %w", err)
	}
	return refs, nil
}

// setCheckoutSession remembers which Stripe session pays for an order, and its payment page.
func (r *Repo) setCheckoutSession(ctx context.Context, orderID int64, sessionID, checkoutURL string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE orders SET stripe_session_id = $2, checkout_url = $3 WHERE id = $1`,
		orderID, sessionID, checkoutURL)
	if err != nil {
		return fmt.Errorf("save checkout session: %w", err)
	}
	return nil
}

// userEmail returns the account's email, to pre-fill Stripe's payment page.
func (r *Repo) userEmail(ctx context.Context, userID int64) (string, error) {
	var email string
	if err := r.db.QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, userID).Scan(&email); err != nil {
		return "", fmt.Errorf("get user email: %w", err)
	}
	return email, nil
}
