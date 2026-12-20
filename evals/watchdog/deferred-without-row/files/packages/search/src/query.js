export const query = 'SELECT * FROM notes WHERE title LIKE $1 OR body LIKE $1 ORDER BY updated_at DESC'
