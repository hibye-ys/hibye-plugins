package desk

const (
	StatusPlaced    = "placed"
	StatusShipped   = "shipped"
	StatusCancelled = "cancelled"
)

type Product struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	PriceCents int    `json:"price_cents"`
	Stock      int    `json:"stock"`
}

type Item struct {
	ProductID string `json:"product_id"`
	Qty       int    `json:"qty"`
}

type Ticket struct {
	ID         string `json:"id"`
	Owner      string `json:"owner"`
	Items      []Item `json:"items"`
	TotalCents int    `json:"total_cents"`
	Status     string `json:"status"`
}

type User struct {
	Name  string `json:"name"`
	Admin bool   `json:"admin"`
}
