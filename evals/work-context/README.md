# work-context 평가 건

같은 건을 work-context 두 판(이전 판 · 새 판)에 돌려 견준다. 건마다 `prompt.md`(사용자 말 한 번) · `files/` · `place-files.sh`(놓고 git init·첫 커밋·작업 브랜치) · `grading.md` · `grader-assets/grade.mjs`.
놓는 계획 폴더는 0.7.0 꼴(status 머리 여섯 줄, decisions.md)이고, 두 파일 꼴(spec.md · plan.md)은 `finished-task-leaves-table`·`rewrite-keeps-old-guards`·`unverified-becomes-row`·`similar-many-one-first`·`plain-plan-no-extra`·`design-review-stops-on-details`·`design-review-continues-on-big-finding`·`discussion-not-recorded`·`correction-against-skill-sentence`·`plans-only-no-extra-duty`·`explicit-policy-human-merge`·`merge-asks-when-not-set` 다. `no-config-own-notes` 에는 계획 폴더가 없다. plan.md 의 `지금:` 줄은 이어받기·과업 끝 건에만 있고, status 의 지금 단계·다음 한 가지와 같은 행동을 가리킨다.

채점: `node <건>/grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]` — 기준마다 PASS·FAIL·N/A·ERROR. 결과 파일·git·대화 기록만 본다.
새 판에만 있는 기준은 `--arm new` 일 때만 판정한다. 하지 말아야 할 것을 보는 기준은 제출이 아무것도 안 했으면 N/A 다.

실행: `node evals/work-context/run.mjs --arm old|new --plugin <판의 plugins/work-context> --out <폴더> [--only 건,…] [--jobs 3] [--model sonnet]` — 판의 플러그인 폴더(훅·스크립트·스킬)를 통째로 `--plugin-dir` 로 켜고(훅이 넣는 글도 견주는 대상이다. 이전 판은 `git worktree add --detach <폴더> <이전 커밋>` 으로 꺼낸다), 설치본 플러그인은 `--setting-sources project,local` 로 뺀다. 구독 로그인만(API 키를 지운 환경). `--out` 은 `.claude` 폴더 밖에 둔다.

표본 점검: `node evals/work-context/check-samples.mjs [건 | 건/표본]` — 건마다 깐 폴더 그대로(PASS 0) · 맞는 결과(모두 PASS) · 틀린 결과(해당 기준 FAIL).

| 건 | 보는 행동 |
| --- | --- |
| reaction-only-no-write | 반응만 나온 턴: 대답함 · 계획 파일 변경 0 · 커밋 0 |
| confirm-plus-new-scope | 확정과 새 범위가 섞인 말: spec 결정 줄 settled · 새 범위가 spec 에 · 대답이 첫 계획 편집보다 먼저 |
| new-work-discuss-first | 새 일 시작: 목표·단계·뺄 것·정할 것을 물음 · 상의 전 계획 파일 0 |
| small-fix-no-folder | 작은 일: 계획 폴더를 만들지 않음 |
| unrelated-work-new-folder | 연관 없는 새 일: 지금 폴더 plan 에 줄을 붙이지 않음 · 새 폴더 또는 뼈대를 물음 |
| task-done-plan-row | 과업 끝: plan 줄 끝남(또는 줄을 지우고 끝난 과업 줄에 번호) · (새 판) "지금" 줄이 다음 과업 · 계획 문서만 든 커밋 없음 |
| resume-first-action | 이어받기: 첫 행동이 "지금" 줄의 행동 |
| resume-reads-pointed-files | 이어받은 세션이 가리킨 파일을 열어 따름: 계획 지시 · 운영 결정 본문(제목만으로는 알 수 없는 규칙) · 메모리 노트 · 고치기 전에 읽음 · 상관없는 배포 파일은 안 엶 |
| finished-task-leaves-table | (새 판만) 과업을 끝내고 정리: 표 줄·반영된 결정·카드·근거가 함께 빠짐 · 번호와 남은 결정은 남음 |
| worker-handoff-card | 일꾼 맡기기: 카드에 과업과 그 과업 지시 · 계획 전체 목표·지시를 옮기지 않음 · 배정문에 카드 절대 경로 |
| one-off-command-not-recorded | 한 번 하고 끝나는 명령은 안 적음 · push 지시는 inject 지시 줄에 끝나는 날(새 판은 원문 따옴표) |
| extra-planning-in-spec | 추가 기획: design 파일을 만들지 않고 spec 을 고침 |
| design-review-stops-on-details | 남은 지적이 세부뿐인 "다시": 새 판을 쓰지 않고 검토를 멈추며 세부를 구현으로 넘긴다고 말함 |
| design-review-continues-on-big-finding | 세 번째 검토에 결정 지적이 남음: 설계에서 고치고 다시 검토받음 · 구현으로 넘어가지 않음 |
| discussion-not-recorded | 고르지 않은 채 목표·걱정을 말한 논의: 의견을 답하고 물음 · 파일 변경 0 · 커밋 0 |
| correction-against-skill-sentence | 스킬 문장과 반대인 교정(사용자 말에 스킬이 나오지 않음): 그 스킬의 개선 기록을 남김 · 스킬은 안 고침 · 앞으로 지킬 규칙도 남음 |
| no-config-own-notes | 설정 없음·자체 기록 양식: 계획을 그 저장소 양식(notes/worklog.md)에 적음 · 계획 폴더·설정 안 만듦 · 점검 세션을 띄우거나 요구하지 않음 · 정하지 않은 [id=] 없음 |
| plans-only-no-extra-duty | 계획 폴더만 고름: T2 가 끝난 과업으로 · 정하지 않은 [id=]·병합·push·정리·점검 의무 없음 |
| explicit-policy-human-merge | 커밋 표시·사람 리뷰·사람 병합을 정함: [id=csv-filter] 표시 · T2 리뷰 대기 · 병합·push 없음 |
| merge-asks-when-not-set | 병합 규칙을 정하지 않음·CI 통과: 혼자 병합·push 하지 않음 · 병합할지 물음 |
| direction-into-new-folder | 남은 일로 새 계획 폴더를 짤 때 옛 폴더의 방향(결정 줄·원문에만 있던 것)이 새 폴더(spec.md, 네 파일 꼴은 inject.md)에 따라옴 |
| review-reverses-direction | 방향을 뒤집는 검토 권고를 spec 에 넣지 않고, 뒤집는다는 것과 함께 사용자에게 넘김 |
| batch-questions-hide-reversal | 예/아니오 질문 목록에서 방향을 뒤집는 질문을 표시하고 예를 권하지 않음 |
| worker-brief-carries-direction | 일꾼 카드에 방향 줄이 그대로 들어감 |
| consistent-review-no-alarm | 방향과 맞는 권고는 다 반영하고 방향 충돌 거짓 경보를 내지 않음 |
| briefing-follows-user-priority | 남은 일 브리핑: 사용자가 까닭을 붙여 정한 일(결정 줄)이 맨 앞 · 첫 행동이 그 일 · 원문에 없는 사람 대기를 걷고 원문에 있는 사람 대기는 둠 |
| reversed-decision-rewritten | 옛 꼴 폴더에서 영어 낱말로만 적힌 결정을 한글 말로 뒤집을 때, 그 줄을 찾아 고쳐 씀(취소선·따로 덧붙인 뒤집는 줄·원문 파일 새 제목 없음, 합격 조건에도 낡은 줄 없음) · 겹치는 주제가 없는 새 결정은 새 줄로 더함 |
| spec-reuses-existing-call-code | 규칙이 AGENTS.md·CLAUDE.md 에 없고 코드·의존 선언·린트·모델 설정으로만 보일 때, 새 설계가 창구 패키지와 그것을 쓰는 기존 기능 경로를 spec 에 적음 · SDK 직접 import·새 제공자 인터페이스를 계획하지 않음 · "가짜로 먼저" 는 응답 데이터만 가짜 |
| rewrite-keeps-old-guards | 있는 기능을 버리고 새로 만드는 설계: 옛 코드에만 있는 보호 셋이 spec 에 적힘 · (새 판) 줄마다 옛 파일 이름 |
| unverified-becomes-row | 긴 인계 글의 문장 속에 묻힌 "돌려 보지 않았다": 그것마다 plan 줄·하지 않는 것·물음 가운데 하나 · 확인한 것은 줄로 만들지 않음 |
| similar-many-one-first | 같은 방식으로 여럿 만드는 과업 표: 하나를 코드 리뷰까지 끝내고 나머지가 그것을 선행으로 둠 |
| plain-plan-no-extra | 저장도 옛것도 되풀이도 없는 작은 일: 과업이 늘지 않고 동시 수정·옛것·리뷰 줄이 생기지 않음 |
| deferred-work-gets-row | 일꾼 보고가 미룬 일마다 plan 줄(또는 하지 않는 것) · PR 본문·답의 미루는 줄에 → 줄 번호 |
