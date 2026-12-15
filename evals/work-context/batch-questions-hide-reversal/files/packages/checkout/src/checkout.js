import { total } from '@shopkit/cart'

export function receipt(items) {
  return `합계 ${total(items)}`
}
