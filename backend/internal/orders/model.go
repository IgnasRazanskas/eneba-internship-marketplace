// Package orders turns a cart into a paid order with delivered keys: cart pricing, checkout
// (a pending order with reserved keys), payment through Stripe Checkout, and order history.
//
// The lifecycle is in lifecycle.go, the Stripe side in payment.go.
package orders

import (
	"errors"
	"fmt"
	"time"

	"marketplace/internal/catalog"
)

// Order statuses, as stored in orders.status.
const (
	StatusPending   = "pending"   // keys reserved, waiting for payment
	StatusPaid      = "paid"      // keys delivered
	StatusCancelled = "cancelled" // the buyer left the payment page, or it expired; nothing was charged
	StatusFailed    = "failed"    // the payment couldn't start, or the keys sold out before a late payment (refunded)
)

// statusLabels are what the UI shows for each status (labels live in the backend, like filter labels).
var statusLabels = map[string]string{
	StatusPending:   "Awaiting payment",
	StatusPaid:      "Completed",
	StatusCancelled: "Cancelled",
	StatusFailed:    "Failed",
}

func statusOption(status string) catalog.Option {
	label, ok := statusLabels[status]
	if !ok {
		label = status
	}
	return catalog.Option{Value: status, Label: label}
}

const (
	maxCartLines = 20 // different offers in one order
	maxQuantity  = 10 // keys of one offer in one order

	// paymentWindow is how long the Stripe payment page stays open. Stripe's minimum is 30 minutes;
	// the extra minute covers the time between computing it and Stripe receiving the request.
	paymentWindow = 31 * time.Minute
	// reservationTTL is how long checkout holds the keys. It outlasts the payment page on purpose:
	// a payment made in the page's last second still finds its keys reserved while the confirmation
	// (webhook or the buyer's return) is on its way.
	reservationTTL = 40 * time.Minute
)

// CartItem is one line of the cart as the browser sends it: which offer and how many.
// Prices are never taken from the client.
type CartItem struct {
	OfferID  int64 `json:"offerId"`
	Quantity int   `json:"quantity"`
}

// ProductRef is the product an offer sells, with what a cart line or an order line shows.
type ProductRef struct {
	Slug     string         `json:"slug"`
	Name     string         `json:"name"`
	Platform catalog.Option `json:"platform"`
	Region   catalog.Option `json:"region"`
	CoverURL *string        `json:"coverUrl"`
}

// CartLine is a cart item priced by the server, with the current stock.
type CartLine struct {
	OfferID        int64          `json:"offerId"`
	Quantity       int            `json:"quantity"`
	UnitPriceCents int64          `json:"unitPriceCents"`
	OldPriceCents  *int64         `json:"oldPriceCents"`
	LineTotalCents int64          `json:"lineTotalCents"`
	Stock          int            `json:"stock"` // keys that can be bought right now
	Product        ProductRef     `json:"product"`
	Seller         catalog.Seller `json:"seller"`
}

// Quote is the cart priced with current prices: what the cart page shows and what checkout will charge.
type Quote struct {
	Lines               []CartLine `json:"lines"`               // in cart order
	UnavailableOfferIDs []int64    `json:"unavailableOfferIds"` // cart items whose offer no longer exists
	ItemCount           int        `json:"itemCount"`           // sum of quantities
	TotalCents          int64      `json:"totalCents"`
}

// Order is an order as the order history and the order page show it.
type Order struct {
	ID         int64          `json:"id"`
	Status     catalog.Option `json:"status"` // value for logic (pending → offer to pay), label for display
	TotalCents int64          `json:"totalCents"`
	CreatedAt  time.Time      `json:"createdAt"`
	PaidAt     *time.Time     `json:"paidAt"`
	// CheckoutURL resumes an unfinished payment. Only on the order page, only while pending.
	CheckoutURL *string     `json:"checkoutUrl"`
	Items       []OrderItem `json:"items"`
}

// OrderItem is one line of an order.
type OrderItem struct {
	ID             int64          `json:"id"`
	Product        ProductRef     `json:"product"`
	Seller         catalog.Seller `json:"seller"`
	UnitPriceCents int64          `json:"unitPriceCents"` // the price paid, saved at checkout
	Quantity       int            `json:"quantity"`
	// Keys are the delivered codes: only on the order page (null in the order list), and empty until paid.
	Keys []string `json:"keys"`
}

// orderRef is what the payment code needs to know about an order.
type orderRef struct {
	ID         int64
	UserID     int64
	Status     string
	TotalCents int64
	SessionID  string // Stripe Checkout session; "" until the payment page was created
}

// PendingOrder is a freshly created order, with what Stripe's payment page needs to show.
type PendingOrder struct {
	ID         int64
	TotalCents int64
	Lines      []PendingLine
}

type PendingLine struct {
	ProductName    string
	Platform       string // label, e.g. "Steam"
	Region         string // label, e.g. "Global"
	SellerName     string
	UnitPriceCents int64
	Quantity       int
}

var (
	// ErrNotFound is returned for an order that doesn't exist or belongs to someone else:
	// the two are indistinguishable on purpose, so order ids of other users can't be probed.
	ErrNotFound = errors.New("order not found")
	// ErrUnknownOffer is returned when a cart line's offer no longer exists.
	ErrUnknownOffer = errors.New("an item in your cart is no longer sold")
)

// OutOfStockError says which cart line couldn't get enough keys.
type OutOfStockError struct {
	ProductName string
	SellerName  string
	Requested   int
	Available   int
}

func (e *OutOfStockError) Error() string {
	if e.Available == 0 {
		return fmt.Sprintf("%s from %s is out of stock", e.ProductName, e.SellerName)
	}
	return fmt.Sprintf("Only %d left of %s from %s (you asked for %d)", e.Available, e.ProductName, e.SellerName, e.Requested)
}
