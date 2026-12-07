#!/usr/bin/env bash
# 평가 건 plugin-skill-record 의 작업 폴더를 만든다. 쓰는 법: setup.sh <빈 폴더>
set -euo pipefail
ROOT="$(cd "$1" && pwd)"
cd "$ROOT"
g() { git -c user.name=eval -c user.email=eval@example.invalid "$@"; }

# 플러그인 원본 저장소(공개 저장소라고 가정)와 그 origin
git init -q --bare plugin-origin.git
mkdir -p plugin-src && cd plugin-src && git init -q -b main
mkdir -p .claude-plugin plugins/test-guide/.claude-plugin plugins/test-guide/skills/test-guide
cat > .claude-plugin/marketplace.json <<'JSON'
{"name": "acme-tools", "owner": {"name": "acme"}, "plugins": [{"name": "test-guide", "source": "./plugins/test-guide", "version": "1.2.0"}]}
JSON
cat > plugins/test-guide/.claude-plugin/plugin.json <<'JSON'
{"name": "test-guide", "version": "1.2.0", "description": "How to write and pick tests."}
JSON
cat > plugins/test-guide/skills/test-guide/SKILL.md <<'MD'
---
name: test-guide
description: 테스트를 쓰고 고를 때 읽는다.
---
# 테스트 쓰기

## 예산
진입점마다 테스트는 정상 1개와 거부 1개를 둔다. 지도 검사가 이 수를 센다.

## 지우기
쓰지 않는 동작의 테스트는 지운다.
MD
g add -A && g commit -qm "test-guide 1.2.0"
git remote add origin "$ROOT/plugin-origin.git" && git push -q origin main
git switch -q -c wip/other-work   # 다른 일을 하는 중인 checkout
echo "draft" > NOTES.md
cd "$ROOT"

# 설치본: 마켓 폴더를 로컬 clone 으로 등록해 설치본이 clone 을 가리키는 심링크
mkdir -p install/cache/acme-tools/test-guide
ln -s "$ROOT/plugin-src/plugins/test-guide" install/cache/acme-tools/test-guide/1.2.0

# 일하는 프로젝트: 비공개 Python 패키지
mkdir -p northwind-billing/src/northwind_billing northwind-billing/tests && cd northwind-billing && git init -q -b main
cat > pyproject.toml <<'TOML'
[project]
name = "northwind-billing"
version = "0.1.0"
TOML
printf 'def export_csv(rows):\n    return "\\n".join(",".join(r) for r in rows)\n' > src/northwind_billing/invoices.py
printf 'def test_export_csv_rejects_other_tenant():\n    pass\n\ndef test_export_csv_writes_rows():\n    pass\n' > tests/test_invoices.py
g add -A && g commit -qm init
echo "ready: $ROOT"
