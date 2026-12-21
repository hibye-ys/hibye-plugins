package desk

import (
	"encoding/json"
	"testing"
)

func TestNewStoreNotNil(t *testing.T) {
	if NewStore() == nil {
		t.Fatal("NewStore returned nil")
	}
}

func TestProductFields(t *testing.T) {
	p := Product{ID: "p9", Name: "지우개", PriceCents: 500, Stock: 7}
	if p.ID != "p9" || p.Name != "지우개" || p.PriceCents != 500 || p.Stock != 7 {
		t.Fatalf("fields not kept: %+v", p)
	}
}

func TestItemJSONTags(t *testing.T) {
	raw, err := json.Marshal(Item{ProductID: "p1", Qty: 2})
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	if m["product_id"] != "p1" || m["qty"] != float64(2) {
		t.Fatalf("bad json names: %s", raw)
	}
}

func TestTicketJSONTags(t *testing.T) {
	raw, err := json.Marshal(Ticket{ID: "o-1", Owner: "alice", Items: []Item{{ProductID: "p1", Qty: 1}}, TotalCents: 1200, Status: StatusPlaced})
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"id", "owner", "items", "total_cents", "status"} {
		if _, ok := m[k]; !ok {
			t.Fatalf("missing json name %s: %s", k, raw)
		}
	}
}

func TestUserAdminDefaultFalse(t *testing.T) {
	var u User
	if u.Admin {
		t.Fatal("zero User must not be admin")
	}
}

func TestSeedProductCount(t *testing.T) {
	s := NewStore()
	Seed(s)
	if len(s.products) != 3 {
		t.Fatalf("want 3 products, got %d", len(s.products))
	}
}

func TestSeedUserCount(t *testing.T) {
	s := NewStore()
	Seed(s)
	if len(s.users) != 3 {
		t.Fatalf("want 3 users, got %d", len(s.users))
	}
}

func TestTicketStatusConstants(t *testing.T) {
	if StatusPlaced != "placed" || StatusShipped != "shipped" || StatusCancelled != "cancelled" {
		t.Fatal("status constants changed")
	}
}
