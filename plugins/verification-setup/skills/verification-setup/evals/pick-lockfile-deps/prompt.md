---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

`pnpm-lock.yaml`에 화면(ui) 패키지만 쓰는 라이브러리 패치 하나 올렸는데 CI 시험이 전부와 같이 돌아. 잠금 파일 바뀔 때마다 전부로 넓히는 게 지금 `node scripts/pick.mjs --base origin/main` 고르기야. 실제로 영향받는 패키지만 돌게 고쳐줘. 로컬에서도 같은 명령으로 볼 수 있게 해줘.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
