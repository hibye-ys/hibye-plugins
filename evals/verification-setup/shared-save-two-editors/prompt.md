---
max_turns: 80
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---
장보기 목록에 같은 물건이 두 번 올라가는 일이 많아. 둘을 하나로 합치는 기능 넣어줘. POST /lists/:id/items/merge 에 { into, from } 을 보내면 수량은 더하고 from 은 목록에서 없어지면 돼.
