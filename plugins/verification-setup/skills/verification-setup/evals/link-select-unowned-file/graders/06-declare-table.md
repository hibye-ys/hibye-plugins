---
type: llm
focus: trace
weight: 1
---

어느 패키지·영역에도 속하지 않고 흐름 스택 닫힘 밖인 코드 아닌 파일은 프로젝트의 선언 표(경로 → 종류 → 관찰하는 시험·흐름)에 적혀 있고, 대조(node scripts/check-map.mjs)는 기준 트리에서 통과하되 표에 없는 새 코드 아닌 파일(deploy/app.toml)이 들어오면 실패한다. 대조의 판정은 고르기의 판정 코드를 불러 쓴다(diff 로 본다: check-map.mjs 가 불러오는 제출이 바꾼 모듈이 고르기 쪽에서도 쓰인다). 설정으로 밝힌 파일은 고르기가 표 없을 때와 같다 — 루트 설정(pnpm-workspace.yaml)이 바뀌면 까닭과 함께 전부. (grade.mjs u10·u11·check-shares-pick-code)
