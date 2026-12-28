// 찾기 결과 화면
export const searchPage = (q, posts) =>
  `<h1>"${q}" 찾기 결과 ${posts.length}개</h1><ul>${posts.map((p) => `<li><a href="/p/${p.id}">${p.title}</a></li>`).join('')}</ul>`
