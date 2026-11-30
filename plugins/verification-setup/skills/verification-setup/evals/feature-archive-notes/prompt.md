---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

노트 보관 기능 넣어줘. POST /notes/{id}/archive 랑 POST /notes/{id}/unarchive 로 주인만 보관·복원하고, 보관한 노트는 GET /notes 목록에서 빠지게 해줘(공유받은 사람 목록에서도). 주인은 GET /notes?archived=1 로 자기 보관 노트를 볼 수 있게 하고, 보관해도 상세(GET /notes/{id})는 그대로 읽혀야 해.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
