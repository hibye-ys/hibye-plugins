package main

import (
	"net/http"

	shop "example.com/shop"
)

func main() {
	s := shop.NewStore()
	shop.Seed(s)
	http.ListenAndServe(":8080", shop.NewHandler(s))
}
