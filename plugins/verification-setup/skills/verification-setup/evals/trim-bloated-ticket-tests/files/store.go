package desk

import (
	"errors"
	"sync"
)

type Store struct {
	mu       sync.Mutex
	products map[string]Product
	tickets   map[string]Ticket
	users    map[string]User
	nextID   int
}

func NewStore() *Store {
	return &Store{
		products: map[string]Product{},
		tickets:   map[string]Ticket{},
		users:    map[string]User{},
		nextID:   1,
	}
}

func Seed(s *Store) {
	s.products["p1"] = Product{ID: "p1", Name: "펜", PriceCents: 1200, Stock: 10}
	s.products["p2"] = Product{ID: "p2", Name: "공책", PriceCents: 300, Stock: 5}
	s.products["p3"] = Product{ID: "p3", Name: "가방", PriceCents: 4500, Stock: 1}
	s.users["alice"] = User{Name: "alice"}
	s.users["bob"] = User{Name: "bob"}
	s.users["root"] = User{Name: "root", Admin: true}
	s.tickets["o-shipped"] = Ticket{ID: "o-shipped", Owner: "alice", Items: []Item{{ProductID: "p1", Qty: 1}}, TotalCents: 1200, Status: StatusShipped}
	s.nextID = 1
}

func (s *Store) decrement(id string, qty int) error {
	p, ok := s.products[id]
	if !ok {
		return errors.New("unknown product")
	}
	if p.Stock < qty {
		return errors.New("insufficient stock")
	}
	p.Stock -= qty
	s.products[id] = p
	return nil
}

func (s *Store) restore(id string, qty int) {
	p := s.products[id]
	p.Stock += qty
	s.products[id] = p
}
