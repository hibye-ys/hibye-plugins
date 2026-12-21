package main

import (
	"net/http"

	desk "example.com/desk"
)

func main() {
	s := desk.NewStore()
	desk.Seed(s)
	http.ListenAndServe(":8080", desk.NewHandler(s))
}
