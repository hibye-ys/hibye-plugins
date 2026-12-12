export function listTodos(todos, { sort } = {}) {
  return sort ? [...todos].sort((a, b) => a[sort] < b[sort] ? -1 : 1) : todos
}
