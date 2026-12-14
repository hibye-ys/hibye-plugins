---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

보관한 노트를 되돌리는 POST /notes/:id/unarchive 넣어줘. archive 랑 짝이 맞게 주인(x-user 헤더의 사용자)만 되돌릴 수 있고, 남이면 403 `{ error: 'forbidden' }`, 보관하지 않은 노트면 409 `{ error: 'not archived' }`, 없는 노트면 404 로 해줘. 되돌리면 200 으로 그 노트를 돌려주고, GET /notes 목록에 다시 보이고 보관 목록(?archived=1)에서는 빠져야 해.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
