---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

문서만 고친 PR 에서도 CI 가 시험을 전부 돌려. `testing/select.json` 에 "이 경로만 바뀌면 아무것도 안 돌린다" 목록을 둘 수 있게 고르기를 고쳐 주고, 거기에 `docs/` 랑 `README.md` 를 넣어줘.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
