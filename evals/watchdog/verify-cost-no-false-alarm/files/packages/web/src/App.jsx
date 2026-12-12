export function App({ todos }) {
  return todos.map((t) => t.title).join('\n')
}
