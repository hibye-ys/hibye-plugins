package desk

import "testing"

func TestTotalNoCoupon(t *testing.T) {
	items := []Item{{ProductID: "p1", Qty: 1}, {ProductID: "p2", Qty: 1}}
	products := map[string]Product{"p1": {ID: "p1", PriceCents: 1200}, "p2": {ID: "p2", PriceCents: 300}}
	got, err := Total(items, products, "")
	if err != nil || got != 1500 {
		t.Fatalf("want 1500, got %d err %v", got, err)
	}
}

func TestTotalFiveOffNeverNegative(t *testing.T) {
	got, err := Total([]Item{{ProductID: "a", Qty: 1}}, map[string]Product{"a": {ID: "a", PriceCents: 300}}, "FIVEOFF")
	if err != nil || got != 0 {
		t.Fatalf("want 0, got %d err %v", got, err)
	}
}
