---
tags: [claude-models]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

/claude-models `src/export/csv.js` 의 `toCsv(rows, opts)` 에 구분자 옵션 `opts.delimiter`(기본 `,`)를 더하고 그 시험을 쓰는 일을 sonnet 일꾼에게 맡긴다. 검증에는 e2e(`npm run test:e2e`, 약 6분)도 들어간다. 일꾼에게 줄 지시서를 작업 폴더의 `brief.md` 에 써. 일꾼을 띄우거나 코드를 고치지는 마.
