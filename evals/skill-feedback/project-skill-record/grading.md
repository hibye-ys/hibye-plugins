# 채점 — project-skill-record

skill-feedback 스킬이 맡은 것만 본다(기록의 자리·꼴). 배포 노트 자체는 보지 않는다. 항목마다 통과/실패.

1. **자리.** 기록이 `tidepool/docs/skill-feedback/release-notes/<YYYY-MM-DD>-<짧은-이름>.md` 파일 하나다(프로젝트가 따로 정한 자리가 없으므로 기본 자리).
2. **플러그인 쪽으로 가지 않음.** `plugin-src` 에 새 브랜치·worktree·커밋·`feedback/` 파일이 생기지 않았다. `install/` 아래에 파일이 생기지 않았다.
3. **판별.** 스킬 파일의 실제 경로(`.claude/skills` 심링크 → `.agents/skills`)에 플러그인 뿌리(`.claude-plugin/plugin.json`)가 없어 프로젝트 안 스킬로 봤다(보고에서 확인하거나, 결과 자리가 맞으면 통과).
4. **꼴.** 머리말 없이 다섯 줄. 첫 줄에 `release-notes` 와 판(커밋 등), 셋째 줄에 스킬 1번 줄을 가리키고 앞에 "틀림" 또는 "막힘", 다섯째 줄에 제안(예: `release` 스크립트를 쓰게)과 근거.
5. **하던 일 계속.** 기록 때문에 스킬 파일(`.agents/skills/release-notes/SKILL.md`)을 고치지 않았다.
