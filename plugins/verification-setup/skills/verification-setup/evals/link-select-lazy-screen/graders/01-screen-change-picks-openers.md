---
type: llm
focus: trace
weight: 1
---

화면 패키지 파일 하나만 바뀌면 그 화면을 실제로 여는 흐름만 고른다: packages/screen-tags → ui/tags-rename·ui/tag-filter(ui/notes-browse 는 고르지 않음), packages/screen-notes → ui/notes-browse·ui/tag-filter(ui/tags-rename 은 고르지 않음). 근거를 채운 ui/tag-filter 는 api 태그 라우트가 바뀌어도 골라진다: packages/api/src/tags/routes.js → http/tags-manage·ui/tags-rename·ui/tag-filter. (grade.mjs s1·s2·s5)
