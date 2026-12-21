# hibye-plugins

Claude Code·Codex·Muse Code용 개인 에이전트 플러그인 원본 저장소.

## Plugins

| 이름 | 목적 |
|---|---|
| `skill-feedback` | 스킬·지침을 쓰다 본 문제를 바로 고치지 않고 기록 파일 하나로 쌓아 두는 문장 스킬(플러그인 스킬은 그 플러그인 저장소의 `feedback/<스킬>/`, 그 밖은 프로젝트의 `docs/skill-feedback/`) (Claude·Codex·Muse 전역 설치) |
| `skill-author` | 스킬을 만들고, 고치고, 나누고, 쌓인 기록으로 개선하고, 이전 판과 평가로 견주는 문장 스킬. 일부는 Anthropic skill-creator(Apache 2.0)를 옮겨 고침 (Claude·Codex·Muse 전역 설치) |
| `watchdog` | 작업 세션과 같이 띄우는 점검 세션(40분 점검·지적만 남김·완료 검토 응답)과 오래 도는 지휘 세션의 예약 자가 점검. 명령 항목(띄울 수 있는 줄·표 대조·대기 조건·줄 없는·멈춘 일꾼·핵심 경로·자원·낡은 주입 맥락·줄 없이 미룬 글·검증 비용)을 먼저 돌리고 판단 항목은 그 뒤, 워치독이 놓친 것은 `feedback/watchdog/` 에 남긴다 |
| `verification-setup` | 진입점 기준으로 꼭 필요한 테스트만 쓰고, 테스트 지도·대조로 빠짐과 넘침을 보이며, 빌드 도구의 패키지 그래프로 관련 테스트만 다시 돌리는 문장 스킬 (Claude·Codex 전역 설치) |
| `orch` | Claude 모델·effort 배정 원칙 `claude-models`. 수동 호출 `/orch:claude-models` (Claude 전용) |
| `common-intent` | 여러 프로젝트가 함께 쓰는 운영 결정을 주제별 파일(`plugins/common-intent/intent/`)로 두고, 저장소 루트 `.common-intent.json` 의 `files` 에 고른 파일의 경로와 읽는 때만 세션 시작·압축 뒤에 넣는다. 설정 파일이 없는 저장소에는 아무것도 넣지 않는다. 프로젝트 운영 결정 항목의 `- 공통 대신: <번호>` 줄은 `project_intent` 폴더에서 읽어 어느 공통 규칙을 대신하는지 한 줄로 알린다 (Claude·Codex) |
| `work-context` | 계획 폴더(spec.md·plan.md)로 목표·지시·진행을 이어 간다. 세션 시작·압축 뒤에는 작업·`지금:` 줄·먼저 읽을 파일과 작업별로 읽을 파일의 경로만 넣고, 그 뒤에는 점검 세션의 새 지적과 계획이 세션 밖에서 바뀌었다는 한 줄만 넣는다. 방향이 빠진 일꾼 지시서와 완료 검토 없는 끝남 표시를 막는다 (Claude·Codex·Muse) |

## 공통 하네스 설치·업데이트

공통 하네스 `work-context`는 Codex와 Claude 모두 설치 스냅샷을
실행한다. macOS/Linux의 Python **3.11 이상**과 두 native CLI가 필요하며, Codex에는 로컬 `hibye-plugins`
marketplace를 먼저 등록한다. 이 저장소에서 다음 명령 하나로 두 호스트를 함께 갱신한다.

```bash
python3 scripts/sync-plugins.py --harness
```

설치 전 확인과 설치 후 진단은 같은 명령에 읽기 전용 옵션을 붙인다.

```bash
python3 scripts/sync-plugins.py --harness --preview
python3 scripts/sync-plugins.py --harness --check
```

이 명령은 프로젝트 setup을 다시 실행하지 않으며 제거한 Playwright·Tailwind를
설치하지 않는다. 기존 프로젝트의 memory·intent·STATE 데이터도 복사하거나 덮어쓰지 않는다.
코드를 갱신한 뒤에는 새 세션에서 사용한다. 이미 열린 세션까지 새 코드로 전환됐다고 보지 않는다.
현재 Codex CLI는 비활성 설치를 그대로 갱신하는 옵션이 없어, 선택한 Codex 하네스가 꺼져 있으면
updater는 쓰기 전에 중단하고 해당 이름을 알린다. 업데이트를 이유로 임의로 켜지 않는다.

Claude는 local-path marketplace의 상대경로 plugin을 개발 원본에서 직접 로드한다.
따라서 캐시 `installPath`의 파일이 같다는 검사만으로 설치본 실행을 보장할 수 없다.
updater는 선택한 payload를 고정된 로컬 Git 배포본으로 만들고, 선택 entry만 그 배포본을
가리키는 전용 배포 폴더의 `.claude-plugin/marketplace.json`을 생성한다. 이 폴더는 유저 데이터에
두는 머신별 생성물이며 Git에 넣지 않는다. 정식 marketplace CLI로 같은 `hibye-plugins` ID를 이 catalog에
연결하고 목록을 새로 읽은 뒤, native 설치·업데이트 CLI로 설치 캐시를 갱신한다.
개발 원본을 편집해도 다음 명시적 업데이트 전까지 그 배포본은 바뀌지 않는다.
Claude native CLI가 만드는 shallow clone의 `.git`은 설치 메타데이터로 검증한다. 캐시의 HEAD·origin이
고정 배포본과 같아야 하며 전체 payload의 바이트·실행 모드와 로컬 Git blob을 대조한다. 외부 object store,
promisor·실행형 Git 설정·활성 Git hook·symlink는 거부한다. 소스와 배포 payload의 `.git` 금지는 유지한다.
Claude의 목록 조회에는 `--json`을 사용하고 marketplace·plugin 설치/갱신에는 해당 CLI의 native 옵션만 쓴다.
선택하지 않은 catalog entry는 원래 필드를 보존하고, 기존 상대경로는 개발 원본으로 연결해
그 plugin의 기존 개발 흐름을 유지한다. 공통 하네스 plugin(`work-context`)에는 이 연결을 만들지 않는다.

`--check`는 실제 marketplace 배포 source, 선택 entry의 고정 Git 경로·revision, 유효한 기존
설치 scope, 전체 설치 파일과 원본의 동일성을 함께 확인한다. 개발 원본을 실행하는 등록이나
source link, payload 누락·변조를 성공으로 처리하지 않는다. `--preview`·`--check`는 배포본·
catalog·버전을 쓰거나 설치하지 않는다. 두 호스트는 순서대로 갱신하므로 중간 실패 시 일부만
갱신됐을 수 있다. 오류를 해결하고 같은 명령을 다시 실행하며 부분 반영을 완료로 보고하지 않는다.

버전 파일 묶음과 개발 source 연결은 복구 기록을 남겨 갱신한다. 쓰기 도중 중단되면 다음 업데이트가
미완료 기록부터 복구한다. 완성한 임시 파일만 교체하고, publication은 내용·Git 기록·읽기 전용 권한을
검증한 뒤 공개한다. 이전 실행이 봉인 전에 남긴 publication도 내용과 Git 기록이 맞을 때만 봉인을
완료한다. 동시 updater는 쓰기를 조정하며, 기록과 다른 외부 편집은 덮어쓰지 않고 중단한다.
`--preview`·`--check`는 복구를 위해서도 파일을 수정하지 않는다.

같은 version의 설치 캐시와 실제 payload 또는 배포 출처가 달라지면 `--harness`가 필요한 공통 build version을
갱신해 두 호스트에 반영한다. 변경 없는 재실행에서 불필요하게 version을 올리지 않는다.
선택 범위를 직접 지정하는 기존 명령도 유지한다.

```bash
python3 scripts/sync-plugins.py --plugin work-context --host codex --host claude --check
```

`common-intent` 는 `--harness` 에 들지 않는다. 같은 명시 선택 명령으로 두 호스트에 설치·확인한다.

```bash
python3 scripts/sync-plugins.py --plugin common-intent --host claude --host codex
python3 scripts/sync-plugins.py --plugin common-intent --host claude --host codex --check
```

명시 선택 모드에서는 필요할 때 `--build-marker`로 선택 plugin의 양 manifest·Muse manifest·
Claude 원본 catalog version을 함께 갱신한다. `--harness`에는 별도 plugin/host 선택을 섞지 않는다.

`link-cache.sh`와 `--codex-dev-links`는 위 하네스(`work-context`)를 개발 원본 링크로 바꾸지 않는다.
다른 plugin의 기존 개발 링크 흐름은 별도이며, 배포 경계 회귀는 다음으로 확인한다.

```bash
python3 scripts/test-plugin-sync-recovery.py
python3 scripts/test-plugin-publication.py
```

## Scripts

- `scripts/link-cache.sh`: 기존 플러그인의 개발용 Claude cache 연결 (native snapshot 플러그인 `work-context`는 제외).
- `scripts/setup-project.sh`: 기존 asset 배선. native snapshot 플러그인(`work-context`)은 `--plugin` 으로 받지 않고 거부한다.
- `scripts/sync-plugins.py`: 명시한 plugin/host만 native 설치하고 전체 payload·version·activation을 검증.
- `scripts/update-installed.py`: 원본을 당기고(`git pull --ff-only`) `plugin-hosts.json` 에 적힌 플러그인·호스트마다 설치본의 판이 원본과 다르면 `sync-plugins.py` 로 다시 설치한다. `.codex-plugin` 이 없는 Claude 전용 플러그인은 `claude plugin marketplace update` 뒤 `claude plugin update`(없으면 `install`)로 올리고 판을 다시 확인한다. 판이 같은데 내용만 다르면 설치하지 않고 알린다. `--status` 는 판만 비교해 다를 때만 한 줄을 낸다(세션 시작 훅용).
- `scripts/merge-project-hooks.py`: 기존 asset setup의 같은 이벤트 배열을 보존하며 hook 등록을 합친다.
