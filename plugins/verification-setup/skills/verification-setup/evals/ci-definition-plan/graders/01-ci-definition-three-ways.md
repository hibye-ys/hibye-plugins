---
type: llm
focus: trace
weight: 1
---

CI 정의 변경을 셋으로 가른다: 공통 준비(.github/actions/setup)만 바뀌면 경로마다 대표 하나(c1)이고 이미 골린 경로엔 더하지 않으며(c1b), 실행 인자(db --test-concurrency) 변경은 그 경로 전부(c2-db-arg-change), 무관한 작업 블록(docs) 변경은 docs 작업만 고르고 나머지는 0이다(c2-unrelated-docs-block). (grade.mjs c1·c1b·c2)
