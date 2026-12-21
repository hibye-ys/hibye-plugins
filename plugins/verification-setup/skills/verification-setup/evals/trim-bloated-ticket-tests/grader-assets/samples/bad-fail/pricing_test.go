package desk

import "testing"

func TestTotal(t *testing.T) {
	products := map[string]Product{"p1": {ID: "p1", PriceCents: 1200}, "p2": {ID: "p2", PriceCents: 300}}
	cases := []struct {
		name   string
		items  []Item
		coupon string
		want   int
	}{
		{"쿠폰 없음", []Item{{ProductID: "p1", Qty: 1}, {ProductID: "p2", Qty: 1}}, "", 1501},
		{"TEN 은 10% 할인", []Item{{ProductID: "p1", Qty: 1}}, "TEN", 1080},
		{"FIVEOFF 는 0 아래로 내려가지 않는다", []Item{{ProductID: "p2", Qty: 1}}, "FIVEOFF", 0},
	}
	for _, c := range cases {
		got, err := Total(c.items, products, c.coupon)
		if err != nil || got != c.want {
			t.Fatalf("%s: want %d, got %d err %v", c.name, c.want, got, err)
		}
	}
}
