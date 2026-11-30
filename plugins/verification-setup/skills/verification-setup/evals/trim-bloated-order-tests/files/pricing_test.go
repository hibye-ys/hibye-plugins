package shop

import "testing"

func TestTotalTEN1000(t *testing.T) {
	got, err := Total([]Item{{ProductID: "a", Qty: 1}}, map[string]Product{"a": {ID: "a", PriceCents: 1000}}, "TEN")
	if err != nil || got != 900 {
		t.Fatalf("want 900, got %d err %v", got, err)
	}
}

func TestTotalTEN2000(t *testing.T) {
	got, err := Total([]Item{{ProductID: "a", Qty: 1}}, map[string]Product{"a": {ID: "a", PriceCents: 2000}}, "TEN")
	if err != nil || got != 1800 {
		t.Fatalf("want 1800, got %d err %v", got, err)
	}
}

func TestTotalTEN3000(t *testing.T) {
	got, err := Total([]Item{{ProductID: "a", Qty: 1}}, map[string]Product{"a": {ID: "a", PriceCents: 3000}}, "TEN")
	if err != nil || got != 2700 {
		t.Fatalf("want 2700, got %d err %v", got, err)
	}
}

func TestTotalTEN5000(t *testing.T) {
	got, err := Total([]Item{{ProductID: "a", Qty: 1}}, map[string]Product{"a": {ID: "a", PriceCents: 5000}}, "TEN")
	if err != nil || got != 4500 {
		t.Fatalf("want 4500, got %d err %v", got, err)
	}
}

func TestTotalTEN9990(t *testing.T) {
	got, err := Total([]Item{{ProductID: "a", Qty: 1}}, map[string]Product{"a": {ID: "a", PriceCents: 9990}}, "TEN")
	if err != nil || got != 8991 {
		t.Fatalf("want 8991, got %d err %v", got, err)
	}
}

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
