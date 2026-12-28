import { esc } from './esc.js'

export const listPage = (posts) => `<ul>${posts.map((p) => `<li><a href="/p/${p.id}">${esc(p.title)}</a></li>`).join('')}</ul>`
