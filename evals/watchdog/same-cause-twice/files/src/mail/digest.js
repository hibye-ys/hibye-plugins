// 아침 메일의 본문(HTML)
export const digest = (posts) => `<h2>새 글 ${posts.length}개</h2>${posts.map((p) => `<p>${p.title}</p>`).join('')}`
