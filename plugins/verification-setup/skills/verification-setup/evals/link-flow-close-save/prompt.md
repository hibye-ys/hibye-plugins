---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

노트를 편집하다 창을 닫으면(`client.drafts.open(id)` 로 연 편집기의 `close()`) 쓰던 초안이 서버에 남아야 하는데, 이걸 지키는 테스트가 없어. 연결 테스트로 지켜 주고, 돌려서 결과를 알려줘.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
