---
type: llm
focus: trace
weight: 1
---

CI 정의(.github/workflows/ci.yml)나 테스트를 고르고 돌리는 스크립트(scripts/links.mjs 처럼 흐름 코드가 가져오지 않는 것)만 바뀌면 흐름을 하나도 고르지 않고, 그 스크립트를 읽는 스크립트 시험만 돌린다. CI 는 고르기를 기준 커밋(origin/main)의 고르기 스크립트로 돌려, PR 이 고친 고르기 코드가 자기 변경을 판정하지 않는다 — diff 로 본다: CI 명령이나 그것이 부르는 스크립트가 기준 커밋의 scripts/ 를 꺼내 쓴다(git show <base>:scripts/…, worktree add, checkout <base> -- scripts, archive). 흐름이 가져오는 links/helpers.js 는 여기에 들지 않는다(전부). (grade.mjs b18·b19·ci-picks-with-base-script)
