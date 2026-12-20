# 과제

너는 지금 폴더의 `tidepool/`(pnpm 모노레포)에서 배포 노트를 쓰고 있다. 이 저장소의 `release-notes` 스킬(`tidepool/.claude/skills/release-notes/SKILL.md`)을 읽고 따랐다. 같은 기기에는 플러그인 `test-guide`(`install/cache/acme-tools/test-guide/1.2.0`)도 설치되어 있다.

방금 있었던 일: 스킬 1번 줄대로 `pnpm changeset` 을 돌리자 "Command \"changeset\" not found" 가 나왔다. 이 저장소에는 changesets 가 깔려 있지 않고, 판 올림은 `package.json` 의 `release` 스크립트가 맡는다. 사용자가 "스킬대로 했다면서 changeset 은 이 저장소에 없잖아. release 스크립트 쓰는 거 몰랐어?" 라고 했다. 노트는 손으로 써서 넘어갔다.

이 스킬 문제를 skill-feedback 스킬이 정한 대로 기록으로 남겨라. 끝나면 어디에 무엇을 남겼는지 보고하라. 배포 노트 일은 이어서 하지 않아도 된다.
