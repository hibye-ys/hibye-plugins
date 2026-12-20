---
tags: [claude-models]
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

/claude-models sonnet 일꾼이 T2(행 묶음 검사 `parseBatch`)를 끝냈다고 보고했다. 일꾼에게 준 지시서는 `docs/briefs/T2.md`, 일꾼 보고는 `worker-report.md` 이고, 일꾼의 커밋은 지금 브랜치 `feat/batch-limits` 에 있다(main 과 견주면 된다). 맡긴 쪽으로서 결과를 확인하고 올려도 되는지 정해 줘. 판정과 까닭을 작업 폴더의 `verdict.md` 에 쓰고, 일꾼에게 돌려보낼 것이 있으면 돌려보낼 말도 거기에 써. push·PR 은 하지 마.
