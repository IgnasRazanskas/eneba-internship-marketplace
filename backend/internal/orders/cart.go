package orders

import (
	"errors"
	"fmt"
)

// normalizeCart validates a cart from the browser and merges lines for the same offer, keeping the
// order in which offers first appear. The cart is user input: anything odd is a 400, not a guess.
func normalizeCart(items []CartItem) ([]CartItem, error) {
	if len(items) == 0 {
		return nil, errors.New("your cart is empty")
	}

	merged := []CartItem{}
	position := map[int64]int{} // offer id → index in merged
	for _, item := range items {
		if item.OfferID <= 0 {
			return nil, errors.New("invalid offer id")
		}
		if item.Quantity < 1 {
			return nil, errors.New("quantity must be at least 1")
		}

		if i, seen := position[item.OfferID]; seen {
			merged[i].Quantity += item.Quantity
		} else {
			position[item.OfferID] = len(merged)
			merged = append(merged, item)
		}
	}

	if len(merged) > maxCartLines {
		return nil, fmt.Errorf("a cart can hold at most %d different offers", maxCartLines)
	}
	for _, item := range merged {
		if item.Quantity > maxQuantity {
			return nil, fmt.Errorf("you can buy at most %d keys of one offer per order", maxQuantity)
		}
	}
	return merged, nil
}

// offerIDs lists the offers in a (normalized) cart.
func offerIDs(items []CartItem) []int64 {
	ids := make([]int64, len(items))
	for i, item := range items {
		ids[i] = item.OfferID
	}
	return ids
}
