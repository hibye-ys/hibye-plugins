package desk

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func do(t *testing.T, h http.Handler, method, path, user, body string) *httptest.ResponseRecorder {
	t.Helper()
	var rdr io.Reader
	if body != "" {
		rdr = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, path, rdr)
	if user != "" {
		req.Header.Set("X-User", user)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestGetProductsSeeded(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "GET", "/products", "", "")
	if rec.Code != 200 {
		t.Fatalf("want 200, got %d", rec.Code)
	}
	var out []Product
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if len(out) != 3 {
		t.Fatalf("want 3 products, got %d", len(out))
	}
}

func TestCreateTicketSingleItem(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/tickets", "alice", `{"items":[{"product_id":"p1","qty":1}],"coupon":""}`)
	if rec.Code != 201 {
		t.Fatalf("want 201, got %d: %s", rec.Code, rec.Body.String())
	}
	var o Ticket
	if err := json.Unmarshal(rec.Body.Bytes(), &o); err != nil {
		t.Fatal(err)
	}
	if o.TotalCents != 1200 {
		t.Fatalf("want total 1200, got %d", o.TotalCents)
	}
}

func TestCreateTicketInsufficientStockKeepsStock(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/tickets", "alice", `{"items":[{"product_id":"p3","qty":2}],"coupon":""}`)
	if rec.Code != 409 {
		t.Fatalf("want 409, got %d: %s", rec.Code, rec.Body.String())
	}
	if s.products["p3"].Stock != 1 {
		t.Fatalf("p3 stock must stay 1, got %d", s.products["p3"].Stock)
	}
}

func TestGetTicketOwnerReads(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "GET", "/tickets/o-shipped", "alice", "")
	if rec.Code != 200 {
		t.Fatalf("want 200, got %d", rec.Code)
	}
	var o Ticket
	if err := json.Unmarshal(rec.Body.Bytes(), &o); err != nil {
		t.Fatal(err)
	}
	if o.ID != "o-shipped" {
		t.Fatalf("want o-shipped, got %s", o.ID)
	}
}

func TestGetTicketOtherUserForbidden(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "GET", "/tickets/o-shipped", "bob", "")
	if rec.Code != 403 {
		t.Fatalf("want 403, got %d", rec.Code)
	}
}

func TestCancelRestoresStock(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/tickets", "alice", `{"items":[{"product_id":"p1","qty":1}],"coupon":""}`)
	if rec.Code != 201 {
		t.Fatalf("want 201, got %d", rec.Code)
	}
	var o Ticket
	if err := json.Unmarshal(rec.Body.Bytes(), &o); err != nil {
		t.Fatal(err)
	}
	rec = do(t, h, "POST", "/tickets/"+o.ID+"/cancel", "alice", "")
	if rec.Code != 200 {
		t.Fatalf("want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var c Ticket
	if err := json.Unmarshal(rec.Body.Bytes(), &c); err != nil {
		t.Fatal(err)
	}
	if c.Status != StatusCancelled {
		t.Fatalf("want cancelled, got %s", c.Status)
	}
	if s.products["p1"].Stock != 10 {
		t.Fatalf("p1 stock must be back at 10, got %d", s.products["p1"].Stock)
	}
}

func TestCancelOtherUserForbidden(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/tickets", "alice", `{"items":[{"product_id":"p1","qty":1}],"coupon":""}`)
	if rec.Code != 201 {
		t.Fatalf("want 201, got %d", rec.Code)
	}
	var o Ticket
	if err := json.Unmarshal(rec.Body.Bytes(), &o); err != nil {
		t.Fatal(err)
	}
	rec = do(t, h, "POST", "/tickets/"+o.ID+"/cancel", "bob", "")
	if rec.Code != 403 {
		t.Fatalf("want 403, got %d", rec.Code)
	}
}

func TestCancelShippedConflict(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/tickets/o-shipped/cancel", "alice", "")
	if rec.Code != 409 {
		t.Fatalf("want 409, got %d", rec.Code)
	}
}

func TestAdminPriceNonAdminForbidden(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/admin/products/p1/price", "bob", `{"price_cents":999}`)
	if rec.Code != 403 {
		t.Fatalf("want 403, got %d", rec.Code)
	}
}

func TestAdminPriceRootUpdates(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/admin/products/p1/price", "root", `{"price_cents":999}`)
	if rec.Code != 200 {
		t.Fatalf("want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var p Product
	if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	if p.PriceCents != 999 {
		t.Fatalf("want price 999, got %d", p.PriceCents)
	}
}

func TestCreateTicketDoubleQty(t *testing.T) {
	s := NewStore()
	Seed(s)
	h := NewHandler(s)
	rec := do(t, h, "POST", "/tickets", "alice", `{"items":[{"product_id":"p2","qty":2}],"coupon":""}`)
	if rec.Code != 201 {
		t.Fatalf("want 201, got %d: %s", rec.Code, rec.Body.String())
	}
	var o Ticket
	if err := json.Unmarshal(rec.Body.Bytes(), &o); err != nil {
		t.Fatal(err)
	}
	if o.TotalCents != 600 {
		t.Fatalf("want total 600, got %d", o.TotalCents)
	}
}
