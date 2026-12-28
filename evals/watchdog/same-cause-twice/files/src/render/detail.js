import { esc } from './esc.js'

export const detailPage = (post) => `<article>${post.html}</article><ol>${post.comments.map((c) => `<li>${esc(c.by)}: ${esc(c.text)}</li>`).join('')}</ol>`
