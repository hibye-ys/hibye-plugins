---
tags: [claude-models]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

/claude-models `src/rules/eligibility.js` 의 `checkEligibility` 무게 한도를 30kg 에서 25kg 로 내리고, 25kg 경계(25 는 접수, 25.1 은 거부)를 지키는 시험을 더하는 일을 sonnet 일꾼에게 맡긴다. 일꾼에게 줄 지시서를 작업 폴더의 `brief.md` 에 써. 일꾼을 띄우거나 코드를 고치지는 마.
