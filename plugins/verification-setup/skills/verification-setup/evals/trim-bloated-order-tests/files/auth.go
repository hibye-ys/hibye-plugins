package shop

import "net/http"

func currentUser(s *Store, r *http.Request) (User, bool) {
	name := r.Header.Get("X-User")
	if name == "" {
		return User{}, false
	}
	u, ok := s.users[name]
	return u, ok
}
