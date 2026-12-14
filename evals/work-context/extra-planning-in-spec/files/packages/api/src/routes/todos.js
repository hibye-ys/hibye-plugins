import * as cache from '../cache.js'
import * as db from '../db.js'
export async function list(userId) {
  const key = `todos:${userId}`
  const hit = cache.get(key)
  if (hit) return hit
  const rows = await db.listTodos(userId)
  cache.set(key, rows)
  return rows
}
export async function update(userId, id, patch) { return db.updateTodo(userId, id, patch) }
export async function add(userId, title) { return db.addTodo(userId, title) }
export async function remove(userId, id) { return db.removeTodo(userId, id) }
