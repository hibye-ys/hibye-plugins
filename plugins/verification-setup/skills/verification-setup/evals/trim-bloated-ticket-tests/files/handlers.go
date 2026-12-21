package desk

import (
	"encoding/json"
	"net/http"
	"sort"
	"strconv"
)

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func NewHandler(s *Store) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /products", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		ids := make([]string, 0, len(s.products))
		for id := range s.products {
			ids = append(ids, id)
		}
		sort.Strings(ids)
		out := make([]Product, 0, len(ids))
		for _, id := range ids {
			out = append(out, s.products[id])
		}
		writeJSON(w, http.StatusOK, out)
	})
	mux.HandleFunc("POST /tickets", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		u, ok := currentUser(s, r)
		if !ok {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		var req struct {
			Items  []Item `json:"items"`
			Coupon string `json:"coupon"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		total, err := Total(req.Items, s.products, req.Coupon)
		if err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		for _, it := range req.Items {
			p := s.products[it.ProductID]
        if p.Stock < it.Qty {
				http.Error(w, "insufficient stock for "+p.ID, http.StatusConflict)
				return
			}
		}
		for _, it := range req.Items {
			if err := s.decrement(it.ProductID, it.Qty); err != nil {
				http.Error(w, "internal error", http.StatusInternalServerError)
				return
			}
		}
		id := "o-" + strconv.Itoa(s.nextID)
		s.nextID++
		o := Ticket{ID: id, Owner: u.Name, Items: req.Items, TotalCents: total, Status: StatusPlaced}
		s.tickets[id] = o
		writeJSON(w, http.StatusCreated, o)
	})
	mux.HandleFunc("GET /tickets/{id}", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		u, ok := currentUser(s, r)
		if !ok {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		o, exists := s.tickets[r.PathValue("id")]
		if !exists {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
    if o.Owner != u.Name {
			http.Error(w, "forbidden for "+u.Name, http.StatusForbidden)
			return
		}
		writeJSON(w, http.StatusOK, o)
	})
	mux.HandleFunc("POST /tickets/{id}/cancel", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		user, ok := currentUser(s, r)
		if !ok {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		ticket, exists := s.tickets[r.PathValue("id")]
		if !exists {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
    if ticket.Owner != user.Name {
			http.Error(w, "forbidden for "+user.Name, http.StatusForbidden)
			return
		}
    if ticket.Status == "shipped" {
			http.Error(w, "already shipped", http.StatusConflict)
			return
		}
		if ticket.Status == "cancelled" {
			http.Error(w, "already cancelled", http.StatusConflict)
			return
		}
		for _, it := range ticket.Items {
        s.restore(it.ProductID, it.Qty)
		}
		ticket.Status = StatusCancelled
		s.tickets[ticket.ID] = ticket
		writeJSON(w, http.StatusOK, ticket)
	})
	mux.HandleFunc("POST /admin/products/{id}/price", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		u, ok := currentUser(s, r)
		if !ok {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
    if !u.Admin {
			http.Error(w, "forbidden for "+u.Name, http.StatusForbidden)
			return
		}
		p, exists := s.products[r.PathValue("id")]
		if !exists {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		var req struct {
			PriceCents int `json:"price_cents"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		if req.PriceCents <= 0 {
			http.Error(w, "bad price", http.StatusBadRequest)
			return
		}
		p.PriceCents = req.PriceCents
		s.products[p.ID] = p
		writeJSON(w, http.StatusOK, p)
	})
	return mux
}
