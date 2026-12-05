---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

태그 화면(`packages/screen-tags`) 파일 하나만 고쳐도 CI 가 화면 연결 테스트(`links/ui/`)를 전부 돌려. 그 화면을 실제로 거치는 흐름만 돌게 고르기를 고쳐줘. 돌아야 할 흐름이 빠지면 안 돼.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
