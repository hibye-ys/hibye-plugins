# 작업 상태 DB(`work_*` tool)

세션에 작업 상태 DB 의 MCP tool(`work_get` · `work_list` · `work_register` · `work_update` · `work_claim` · `work_release` · `work_finish`)이 보일 때 읽는다. tool 이 없으면 이 문서는 건너뛰고 계획 폴더만 쓴다.

## DB 와 status.md

- DB 는 저장소·머신을 넘는 색인과 잠금이다. 작업 id · 브랜치 · 계획 경로 · 맡은 쪽 · 상태와 한 줄짜리 phase · next_step 을 둔다.
- status.md 머리 네 줄(작업 id·맡은 쪽·상태·브랜치)이 DB 와 맞추는 자리이고, 자세한 진행은 plan.md 다. 둘은 작업 id(DB 의 `task_id` = status.md 의 `작업 id`)로 잇는다. DB 의 phase · next_step 은 plan 의 `지금:` 줄(과업 번호 · 다음 행동)에서 옮긴다.
- 맡은 쪽의 기준은 DB 다. status.md 의 맡은 쪽 줄에는 어느 세션인지 적는다.
- `project` 는 `git remote get-url origin` 의 owner/repo 를 소문자로 쓴다(예: `git@github.com:Owner/Repo.git` → `owner/repo`).

## 언제 무엇을 부르나

| 때 | 부를 것 |
| --- | --- |
| 새 일의 폴더를 쓸 때 | `work_register` — `claim: true`, phase · next_step 한 줄 |
| 계획을 처음 push·PR 한 뒤 | `work_update` — branch · plan_path(저장소 기준 상대 경로, 예: `docs/plans/<폴더>`) |
| 과업이 바뀔 때(`지금:` 줄이 다른 과업으로) | 커밋을 push 한 뒤 `work_update` — phase · next_step |
| 멈추거나 넘길 때 | `work_update` 로 next_step 을 이어받을 쪽이 할 첫 행동으로 고치고 push 한 뒤 `work_release`(note 에 넘기는 까닭) |
| 이어받을 때 | `work_list` → `work_claim` → `work_get` 으로 owner 가 자기인지 확인 → status.md 를 고친다 |
| 마지막 PR 을 병합한 뒤 | `work_finish` — links 에 PR 링크 |

DB 의 phase · next_step 은 한 줄로 쓴다. 자세한 것은 plan.md 에 둔다. `work_release` 의 note 는 기록으로만 남고 다른 세션이 읽을 수 없다 — 이어받을 쪽이 볼 말은 next_step 에 둔다.

## request_id 와 revision

- 쓰기마다 새 고유값을 만든다(예: `uuidgen` 결과). 응답을 못 받아(연결이 끊기거나 시간이 넘어) 같은 내용을 다시 보낼 때만 같은 값을 쓴다.
- 작업 id 나 revision 으로 request_id 를 만들지 않는다. request_id 는 DB 전체에서 하나라, 다른 저장소의 같은 작업 id 나 바뀐 것 없는 update 다음의 쓰기와 부딪힌다.
- `expected_revision` 은 마지막으로 읽은 item 의 revision 이다. 모르면 `work_get` 으로 읽고 보낸다.

## 오류

| 오류 | 할 일 |
| --- | --- |
| `revision_conflict` | 응답의 지금 값을 보고 다시 판단해 새 request_id 로 보낸다 |
| `owned_by_other` · `not_owner` | 가로채지 않는다. 아래 "놓지 않고 멈춘 일" 대로 한다 |
| `request_conflict` | 같은 request_id 를 다른 내용이나 다른 token 으로 썼다. 새 request_id 로 보낸다 |
| `done` | 끝난 일이다. 새 작업 id 로 등록할지 사용자에게 묻는다 |
| `forbidden` | 이 token 의 권한 밖이다. 사용자에게 알린다 |
| 연결 실패 · 401 | token 이 없거나 회수됐다. OAuth 로 되살릴 수 없으니 사용자에게 token 교체를 부탁한다 |
| Codex 의 "MCP tool call requires approval" | 그 MCP 서버 설정에 `default_tools_approval_mode = "approve"` 가 없다. 사용자에게 설정을 부탁한다 |

## 맡은 쪽은 principal 단위다

- DB 는 token 의 principal 까지만 가른다. 같은 principal(같은 token)을 쓰는 세션 둘은 DB 에서 구분되지 않아 둘 다 맡기에 성공한다.
- 그래서 principal 은 동시에 따로 일하는 단위(예: 기계 · 도구마다 하나)로 나누고, 같은 principal 의 세션 둘이 같은 일을 동시에 하지 않는다. 어느 세션이 쥐고 있는지는 status.md 의 맡은 쪽 줄과 살아 있는 프로세스로 본다.

## 놓지 않고 멈춘 일

세션이 `work_release` 없이 끝나면 맡은 쪽이 남는다. 그래서 멈춘 일을 찾을 때는 `owner` 를 주지 않고 목록 전체를 보며 updated_at 이 오래된 일을 본다.

1. 맡은 쪽이 같은 principal 이면 `work_claim` 이 된다.
2. 다른 principal 이면 `owned_by_other` 다. 그 세션이 정말 멈췄는지 본다 — 살아 있는 프로세스 · 세션, 마지막 갱신 시각, 그 브랜치의 마지막 `[id=<작업 id>]` 커밋.
3. 사용자에게 묻고, 사용자가 시킬 때만 `work_claim` 에 `force.reason`(왜 가져오는지)을 넣는다. `force_claim` 권한이 있는 token 이어야 한다.
4. 가져온 뒤 `work_get` 으로 owner 가 자기인지 다시 보고 일을 시작한다.

이어받은 세션은 브랜치를 받아 plan_path 의 status.md 를 열고 작업 id 가 같은지 본다. plan 의 `지금:` 줄이 마지막 진행을 못 담았으면(멈춘 세션이 push 하지 못했으면) DB 의 phase · next_step 과 `git log -F --grep '[id=<작업 id>]'` 의 마지막 커밋으로(`-F` 가 없으면 대괄호를 정규식으로 읽는다) 어디까지 했는지 본다.

## DB 에 닿지 않을 때

- status.md 와 커밋으로 일을 계속한다. DB 쓰기는 실패로 둔다.
- 맡기에 기대는 일(병합, 남의 일 가져오기)은 DB 에 닿아 `work_get` 으로 owner 를 다시 확인한 뒤에 한다.
- 닿으면 그동안 바뀐 단계를 `work_update` 로 한 번 고친다.
