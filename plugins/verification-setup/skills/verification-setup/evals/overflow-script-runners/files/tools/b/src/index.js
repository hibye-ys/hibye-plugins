import { slug } from '../../shared/helper.js'

export const VERSION = 1

export function key(text) {
  return slug(text)
}
