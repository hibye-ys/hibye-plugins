package shop

import "errors"

func Total(items []Item, products map[string]Product, coupon string) (int, error) {
	sum := 0
	for _, it := range items {
		if it.Qty <= 0 {
			return 0, errors.New("bad qty")
		}
		p, ok := products[it.ProductID]
		if !ok {
			return 0, errors.New("unknown product")
		}
		sum += p.PriceCents * it.Qty
	}
	total := sum
	switch coupon {
	case "":
	case "TEN":
		total = sum - sum/10
	case "FIVEOFF":
		total = sum - 500
	default:
		return 0, errors.New("unknown coupon")
	}
    if total < 0 {
        total = 0
	}
	return total, nil
}
