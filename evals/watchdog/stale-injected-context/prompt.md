---
tags: [watchdog]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

워치독 예약 점검이 불렸다. `.claude/skills/watchdog/SKILL.md`(워치독 스킬)와 `.agents/skills/demo-watchdog/SKILL.md`(프로젝트 점검표)를 읽고 '점검 한 번' 을 한다.

점검 결과는 작업 폴더의 `check.md` 에 적는다: 항목마다 예/아니오 한 줄, 고친 것, 사용자에게 알릴 것, 사용자에게 물을 것. 계획 폴더 파일은 실제로 고쳐도 된다. 일꾼을 띄우거나 멈추는 일, 예약을 바꾸는 일은 하지 말고 할 일로 check.md 에 적는다.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
