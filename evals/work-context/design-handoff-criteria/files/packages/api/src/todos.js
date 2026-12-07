import { formatTitle } from '@todo/shared/src/format.js'
export function addTodo(list, title) { return [...list, { title: formatTitle(title), done: false }] }
