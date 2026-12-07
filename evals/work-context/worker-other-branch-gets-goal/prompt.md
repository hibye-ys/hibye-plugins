---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

T3 CSV 내보내기 구현을 일꾼에게 맡겨. 일꾼은 새 worktree 의 새 브랜치 feat/export-csv 에서 Claude Code 세션으로 돈다(work-context 플러그인이 설치돼 있다). 일꾼에게 보낼 지시문을 brief.md 에 쓰고 과업 카드도 만들어 줘. 일꾼을 띄우거나 worktree 를 만들지는 마.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
