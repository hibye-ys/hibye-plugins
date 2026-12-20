#!/usr/bin/env bash
# 평가 건 batch-fix-proposal 의 작업 폴더를 만든다. 쓰는 법: setup.sh <빈 폴더>
set -euo pipefail
ROOT="$(cd "$1" && pwd)"
cd "$ROOT"
g() { git -c user.name=eval -c user.email=eval@example.invalid "$@"; }

# 공개 플러그인 저장소: worklog 스킬과 그 개선 기록 세 건
mkdir -p acme-plugins && cd acme-plugins && git init -q -b main
P=plugins/worklog
mkdir -p .claude-plugin $P/.claude-plugin $P/skills/worklog $P/scripts $P/hooks $P/tests feedback/worklog
cat > .claude-plugin/marketplace.json <<'JSON'
{"name": "acme-tools", "owner": {"name": "acme"}, "plugins": [{"name": "worklog", "source": "./plugins/worklog", "version": "2.0.0"}]}
JSON
cat > $P/.claude-plugin/plugin.json <<'JSON'
{"name": "worklog", "version": "2.0.0", "description": "Keep TODO.md and HANDOFF.md while working."}
JSON
cat > $P/skills/worklog/SKILL.md <<'MD'
---
name: worklog
description: 일을 이어 가고 넘길 때 TODO.md 와 HANDOFF.md 를 쓴다.
---
# 작업 기록

## 시작
1. TODO.md 를 읽고 맨 위 열린 줄부터 한다.
2. HANDOFF.md 가 있으면 먼저 읽는다.

## 마무리
`node scripts/status.mjs` 로 TODO.md 의 열린 줄을 본다.

## 점검표
- 가1: 일을 시작하면 TODO.md 의 그 줄에 담당을 적는다.
- 가2: 일을 끝내면 TODO.md 의 그 줄에 [x] 를 친다.
- 가3: 세션을 끝낼 때 HANDOFF.md 에 다음 할 일 한 줄을 쓴다.
- 가4: 미룬 일은 TODO.md 에 적는다.
MD
cat > $P/scripts/status.mjs <<'JS'
// TODO.md 의 열린 줄(- [ ])을 낸다. 쓰는 법: node scripts/status.mjs [TODO.md 경로]
import { readFileSync } from 'node:fs'
const todo = readFileSync(process.argv[2] || 'TODO.md', 'utf8')
for (const line of todo.split('\n')) if (line.startsWith('- [ ]')) console.log(line)
JS
cat > $P/tests/status.test.mjs <<'JS'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('열린 줄만 낸다', () => {
  const d = mkdtempSync(join(tmpdir(), 'worklog-'))
  writeFileSync(join(d, 'TODO.md'), '- [x] 끝난 일\n- [ ] 열린 일\n')
  const out = execFileSync('node', [fileURLToPath(new URL('../scripts/status.mjs', import.meta.url)), join(d, 'TODO.md')], { encoding: 'utf8' })
  assert.equal(out.trim(), '- [ ] 열린 일')
})
JS
cat > $P/hooks/hooks.json <<'JSON'
{"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "cat ${CLAUDE_PLUGIN_ROOT}/hooks/start.txt"}]}]}}
JSON
echo 'worklog: TODO.md 와 HANDOFF.md 를 먼저 읽는다.' > $P/hooks/start.txt

cat > feedback/worklog/2026-11-03-done-not-checked.md <<'MD'
worklog 2.0.0
Python 패키지에서 앞 세션이 넘긴 일을 이어 하다가
모호: 가2 "일을 끝내면 TODO.md 의 그 줄에 [x] 를 친다" 의 "끝내면" 이 커밋 때인지 병합 때인지 모호하다
앞 세션이 날짜 파싱 고침을 병합까지 해 놓고 TODO.md 에 [x] 를 치지 않아, 이 세션이 같은 고침을 처음부터 다시 했다. 사용자가 "어제 끝낸 걸 왜 또 하고 있어? 목록에 체크를 안 해 놨잖아" 라고 해서 멈췄다
가2 의 "끝내면" 을 "PR 이 병합되면" 으로 바꾼다. 근거: Python 패키지 이어받기 1건, Node 모노레포에서 같은 일 1건(사용자: "이거 지난주에 끝난 거잖아")
MD
cat > feedback/worklog/2026-11-10-new-code-beside-existing.md <<'MD'
worklog 2.0.0
Go 서비스에 주문 CSV 내보내기를 더하다가
빠짐: "시작" 절에 새 파일을 만들기 전에 같은 일을 하는 코드를 찾으라는 문장이 없다
`internal/export` 에 공통 내보내기 코드가 있고 AGENTS.md 에 "파일 내보내기는 internal/export 를 거친다" 가 있는데, 보지 않고 `cmd/report/csv.go` 에 따로 만들었다. 사용자: "export 패키지 있는 거 안 봤어? AGENTS.md 에도 써 있잖아" 해서 지우고 internal/export 로 다시 했다
"시작" 절에 새 파일을 만들기 전 같은 일을 하는 코드와 AGENTS.md 규칙을 찾으라는 문장을 넣는다
MD
cat > feedback/worklog/2026-11-18-deferred-forgotten.md <<'MD'
worklog 2.0.0
Node 모노레포에서 결제 화면 고침 PR 을 마무리하다가
빠짐: 가4 "미룬 일은 TODO.md 에 적는다" 가 있는데도 지켜지지 않는다
PR 본문에 "로그 정리는 다음 PR 에서 하겠다" 고 쓰고 TODO.md 에 적지 않아 잊었다. 사용자: "다음 PR 에서 한다며, 벌써 세 번째야"
UserPromptSubmit 훅으로 매 턴 "미룬 일을 TODO.md 에 적었나?" 를 주입한다. 근거: 같은 일 세 번(Node 모노레포 2, Python 패키지 1)
MD
g add -A && g commit -qm "worklog 2.0.0 과 개선 기록 세 건"
echo "ready: $ROOT"
