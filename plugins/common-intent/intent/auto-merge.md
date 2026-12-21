# 자동 merge

설명: 검사를 통과한 PR 을 사용자에게 묻지 않고 merge 하는 규칙 — 커밋·push·PR·병합·worktree 를 할 때

## MERGE1 · PR·main 병합: 감사·필수 검사·현재 head 승인 조건을 채운 PR 은 묻지 않고 merge 한다
- 언제: PR·main 병합
- 규칙: 감사(맡긴 쪽이 diff 와 통과 기록을 직접 본 것)와 필수 CI 검사를 통과하고 프로젝트가 정한 현재 head 승인 조건을 채운 PR 은 사용자에게 묻지 않고 merge 하고 결과만 알린다. 통제면(workflow·게이트 정의·hook·배포 호스트 서비스)을 건드린 PR 은 owner 가 지금 head 를 Approve 하기 전에는 자동으로 넣지 않는다. PR 생성과 세션 보관은 사용자 지시를 기다리지 않는다.
- 예: workflow 파일을 고친 PR 은 owner 가 그 head 를 Approve 한 뒤에야 병합기가 넣는다.
- 아님: 방향을 정하는 일(새 계획·스펙·범위)은 사용자와 상의한다(CONV2). merge 전 확인 항목은 GIT7.
- 갱신: 2026-12-22
- 근거: 2026-11-24 "병합은 좀 묻지좀마 어차피해야하는건데"
