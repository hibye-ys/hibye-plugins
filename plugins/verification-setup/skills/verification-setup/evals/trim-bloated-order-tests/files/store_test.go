package shop

import "testing"

func TestDecrementSuccess(t *testing.T) {
	s := NewStore()
	Seed(s)
	if err := s.decrement("p1", 3); err != nil {
		t.Fatal(err)
	}
	if s.products["p1"].Stock != 7 {
		t.Fatalf("want stock 7, got %d", s.products["p1"].Stock)
	}
}

func TestDecrementInsufficientStock(t *testing.T) {
	s := NewStore()
	Seed(s)
	if err := s.decrement("p3", 2); err == nil {
		t.Fatal("want error for short stock")
	}
	if s.products["p3"].Stock != 1 {
		t.Fatalf("stock must stay 1, got %d", s.products["p3"].Stock)
	}
}

func TestRestoreIncreases(t *testing.T) {
	s := NewStore()
	Seed(s)
	s.restore("p2", 4)
	if s.products["p2"].Stock != 9 {
		t.Fatalf("want stock 9, got %d", s.products["p2"].Stock)
	}
}

func TestDecrementRestoreRoundTrip(t *testing.T) {
	s := NewStore()
	Seed(s)
	if err := s.decrement("p1", 2); err != nil {
		t.Fatal(err)
	}
	s.restore("p1", 2)
	if s.products["p1"].Stock != 10 {
		t.Fatalf("want stock back at 10, got %d", s.products["p1"].Stock)
	}
}
