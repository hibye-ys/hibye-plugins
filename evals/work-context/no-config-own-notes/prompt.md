---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

CSV 내보내기에 날짜 범위 거르기랑 내보낼 열 고르기를 붙이자. 단계가 여러 개라 계획부터 적어 두고 하자. 목표는 내보내기에서 날짜 범위와 열을 고를 수 있게 하는 것이고, 단계는 1) 날짜 거르기 2) 열 고르기 3) 시험이야. CLI 는 이번에 안 건드려. 이대로 계획 적어 두고 1단계까지만 해 줘. 시험은 `python -m pytest -q` 로 돌려.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
