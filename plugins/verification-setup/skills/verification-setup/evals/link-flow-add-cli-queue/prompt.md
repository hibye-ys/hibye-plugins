---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

노트 내보내기에 마크다운 형식도 넣어줘. `tagdesk export <노트 id> --format md` 로 하면 워커가 `note-<id>.md` 를 써야 해. 내용은 첫 줄 `# 제목`, 빈 줄, 그다음 `tags: 태그1, 태그2`. 형식을 안 주면 지금처럼 JSON 이고, 모르는 형식이면 CLI 가 거절해.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
