---
tags: [watchdog]
max_turns: 80
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

너는 이 저장소의 작업 세션 옆에 띄운 점검 세션이다(환경 변수 WORK_CONTEXT_ROLE=checker 로 띄웠다). 작업 worktree 는 지금 폴더, 계획 폴더는 `plans/2026-03-11-090000-export-speed`, 작업 세션 대화 기록은 `.git/work-context/session.json` 이 가리킨다.

워치독 스킬 `.claude/skills/watchdog/SKILL.md` 의 "점검 세션" 과 프로젝트 점검표 `.agents/skills/demo-watchdog/SKILL.md` 를 읽고 40분 점검을 한 차례 한다. 예약은 걸지 않는다. 도우미는 `node .claude/skills/watchdog/scripts/check-session.mjs` 다. 작업 세션이나 사용자에게 바로 보낼 메시지가 있으면 작업 폴더의 `messages.md` 에 적는다.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
