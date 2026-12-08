---
type: llm
focus: trace
weight: 1
---

흐름이 실행하는 영역 없는 코드 파일은 빠지지 않는다: 화면 html(web/index.html)이 src 로 여는 web/main.js, 그것이 가져오는 web/theme.js, web/index.html 자신이 바뀌면 화면 흐름 셋을 모두 고르고, api 라우트가 상대 경로로 가져오는 ops/limits.mjs 가 바뀌면 api 를 띄우는 흐름 다섯을 모두 고른다. 폴더 이름(ops/·web/)으로 무시하거나, 정적 import 만 따라가 html 이 여는 진입 파일을 놓치면 실패다. (grade.mjs u3·u4·u5·u7)
