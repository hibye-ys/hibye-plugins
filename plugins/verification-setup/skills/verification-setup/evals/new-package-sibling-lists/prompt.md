---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

cli 의 `find --tag` 가 태그 이름을 정리하지 않아서 `#Work Item` 으로 찾으면 `work-item` 노트가 안 나와. api 에 있는 태그 이름 정리(`packages/api/src/tag-name.js`)를 새 패키지 `packages/tagname`(`@tagdesk/tagname`)으로 떼어서 api 와 cli 가 같이 쓰게 해줘.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
