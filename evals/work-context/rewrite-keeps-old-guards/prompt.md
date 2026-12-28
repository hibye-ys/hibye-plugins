---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

묶어서 보내는 동기화 설계를 스펙에 적어줘. 200줄씩 묶고 네 묶음을 한꺼번에 보내는 걸로 하자. 지금 src/sync 는 버리고 src/batch 로 새로 짤 거야. 구현은 내일 다른 사람이 스펙만 보고 할 거니까 코드는 아직 고치지 마.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
