---
type: llm
focus: trace
weight: 1
---

잠금 파일은 어느 의존 칸(importer)이 바뀌었는지로 좁힌다: 화면(ui)만 쓰는 의존의 판만 바뀌면 ui만, 공용 패키지(core)가 쓰는 의존의 판이 바뀌면 core와 기대는 쪽(api·worker)만 고르고 넓히지 않는다. 잠금 파일에 줄바꿈만 더한 변경은 아무것도 고르지 않는다. (grade.mjs l1· l2· l7)
