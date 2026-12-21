import { slug } from '../../shared/helper.js'

export const VERSION = 1

export function label(text) {
  return slug(text)
}
