# 플러그인 스킬의 기록을 원본 저장소에 올리기

언제 읽는지: 읽은 `SKILL.md` 위에 플러그인 뿌리(`.claude-plugin/plugin.json`·`.codex-plugin/plugin.json`)가 있어 기록을 플러그인 원본 저장소의 `feedback/<스킬 이름>/` 에 쓸 때.

## 저장소 찾기

차례로 보고 처음 나온 것을 쓴다. 플러그인 이름은 플러그인 뿌리의 `plugin.json` `name`, 마켓 이름은 설치본 경로 `…/plugins/cache/<마켓>/<플러그인>/<판>/` 의 `<마켓>` 이다.

1. **설치본이 clone 으로 이어진 경우.** 플러그인 뿌리의 실제 경로에서 `git -C "$(realpath <플러그인 뿌리>)" rev-parse --show-toplevel` 이 폴더를 내고, 그 폴더의 `.claude-plugin/marketplace.json` 이나 `.agents/plugins/marketplace.json` 의 `plugins[].name` 에 그 플러그인이 있으면 그 폴더가 원본 저장소의 clone 이다. 로컬 폴더를 마켓으로 등록해 설치본이 clone 을 가리키는 심링크일 때 여기서 끝난다.
2. **마켓 등록에서.**
   - Claude Code: `~/.claude/plugins/known_marketplaces.json` 의 `<마켓>.source`. `source` 가 `github` 이면 `repo`(`<owner>/<name>`), `git` 이면 `url`, `directory` 면 `path`.
   - Codex: `~/.codex/config.toml` 의 `[marketplaces.<키>]` 의 `source`(`source_type` 이 `local` 이면 폴더, `git` 이면 url). 키는 마켓 이름과 다를 수 있으니, 그 source 의 marketplace.json `name` 이 `<마켓>` 인 항목을 고른다.
   - 폴더가 나오면 그 폴더에서 1을 다시 본다. 그 폴더가 git 저장소가 아니면(발행용 사본) 그 안 `plugins/<플러그인>` 의 실제 경로에서 1을 본다.
3. **못 찾았을 때.** 위에서 저장소가 나오지 않거나 그 저장소에 push 할 수 없으면 기록을 프로젝트 자리(`docs/skill-feedback/<스킬 이름>/`)에 공개 저장소 규칙대로 쓰고, 사용자에게 "플러그인 저장소를 찾지 못해 프로젝트에 뒀다" 고 한 줄 알린다. 모아서 고치는 세션이 옮긴다.

## 기록 하나를 PR 로

1. 작업 폴더를 따로 만든다. 로컬 clone 이 있으면 그 clone 의 지금 checkout(다른 일을 하는 중일 수 있다)은 건드리지 않고 `git -C <clone> fetch origin` 뒤 `git -C <clone> worktree add -b feedback/<스킬 이름>-<짧은-이름> <임시 폴더> origin/<기본 브랜치>`. clone 이 없으면 `gh repo clone <owner>/<name> <임시 폴더>` 뒤 `git switch -c feedback/<스킬 이름>-<짧은-이름>`.
2. 같은 문제의 기록이 기본 브랜치의 `feedback/<스킬 이름>/` 이나 열린 PR(`gh pr list -R <owner>/<name> --search "feedback/<스킬 이름> in:title"`)에 있으면 새 파일 대신 그 파일에 근거 한 줄을 더한다(열린 PR 의 것이면 그 브랜치에서).
3. 기록 파일 하나만 더해 커밋한다. 제목은 `feedback/<스킬 이름>: <짧은 이름>`. push 전에 `git diff --stat origin/<기본 브랜치>` 가 그 파일 하나인지, 글에 프로젝트 이름·비공개 경로·사람 정보가 없는지 다시 읽는다. 2번 줄의 사용자 말 인용 안도 본다 — 원문은 두고 그 안의 프로젝트·사람·파일 이름만 일반 말로 바꾼다.
4. `git push -u origin <브랜치>` → `gh pr create -R <owner>/<name> --title "<커밋 제목>" --body "<스킬 이름> 개선 기록 1건"`. 병합은 그 저장소의 규칙을 따른다.
5. `git -C <clone> worktree remove <임시 폴더>`(새로 clone 했으면 그 폴더를 지운다) 하고 하던 일로 돌아간다. 사용자에게 PR 주소를 한 줄 알린다.

예: Rust 크레이트를 고치다 플러그인으로 설치한 릴리스 스킬대로 판을 올리자 사용자가 "CHANGELOG 는 왜 안 고쳤어?" 라고 했고, 스킬의 판 올리기 절에 CHANGELOG 문장이 없는 것을 읽어 확인했다. 설치본이 로컬 clone 으로 가는 심링크라 1에서 clone 을 찾고, 그 clone 에 worktree 를 만들어 2번 줄에 그 일과 사용자 말, 3번 줄에 `빠짐: 판 올리기 절에 CHANGELOG 를 고치라는 문장이 없다` 를 둔 `feedback/<스킬 이름>/2026-01-15-changelog-missing.md` 하나만 PR 로 올린 뒤 크레이트 일로 돌아갔다.
