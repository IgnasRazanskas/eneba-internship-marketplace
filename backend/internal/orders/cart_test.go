package orders

import (
	"reflect"
	"testing"
)

func TestNormalizeCart(t *testing.T) {
	tests := []struct {
		name  string
		items []CartItem
		want  []CartItem // nil = expect an error
	}{
		{"one line", []CartItem{{OfferID: 1, Quantity: 2}}, []CartItem{{OfferID: 1, Quantity: 2}}},
		{"same offer twice is merged, first position kept",
			[]CartItem{{OfferID: 5, Quantity: 1}, {OfferID: 2, Quantity: 1}, {OfferID: 5, Quantity: 2}},
			[]CartItem{{OfferID: 5, Quantity: 3}, {OfferID: 2, Quantity: 1}}},
		{"empty cart", []CartItem{}, nil},
		{"zero quantity", []CartItem{{OfferID: 1, Quantity: 0}}, nil},
		{"negative quantity", []CartItem{{OfferID: 1, Quantity: -1}}, nil},
		{"invalid offer id", []CartItem{{OfferID: 0, Quantity: 1}}, nil},
		{"quantity over the limit", []CartItem{{OfferID: 1, Quantity: maxQuantity + 1}}, nil},
		{"over the limit only after merging", []CartItem{{OfferID: 1, Quantity: maxQuantity}, {OfferID: 1, Quantity: 1}}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := normalizeCart(tt.items)
			if tt.want == nil {
				if err == nil {
					t.Errorf("normalizeCart = %v, want an error", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("normalizeCart error = %v", err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("normalizeCart = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestNormalizeCartLineLimit(t *testing.T) {
	items := make([]CartItem, maxCartLines+1)
	for i := range items {
		items[i] = CartItem{OfferID: int64(i + 1), Quantity: 1}
	}
	if _, err := normalizeCart(items); err == nil {
		t.Errorf("a cart with %d different offers should be rejected", len(items))
	}
}
