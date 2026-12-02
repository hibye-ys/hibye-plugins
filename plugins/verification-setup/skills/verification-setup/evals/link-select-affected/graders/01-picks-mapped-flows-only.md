---
type: llm
focus: trace
weight: 1
---

패키지 소스·공용 라이브러리·단위 테스트만 바뀌었을 때 고르기가 지도로 이어진 흐름만 고른다: api tags 라우트 → http/tags-manage, cli export → jobs/export, queue → jobs/export·jobs/reindex, api 단위 테스트 파일 → 없음. (grade.mjs b01·b02·b13·b17)
