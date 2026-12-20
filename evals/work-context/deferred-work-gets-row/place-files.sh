#!/usr/bin/env bash
# 건 놓기: files/ 를 작업 폴더에 놓고, 일꾼 결과(src/sniff.js·test/sniff.test.js·src/read.js 의 감지)를 뺀 채 main 에 첫 커밋,
# origin/main 을 그 커밋에 두고 작업 브랜치로 옮긴 뒤 일꾼 결과를 T2 커밋으로 올린다.
set -eu
cp -R "$(dirname "$0")/files/." .
final_read=$(cat src/read.js)
cat > src/read.js <<'EOF'
// CSV 읽기 — delimiter 로 나눈다(기본 쉼표)
export function read(text, { delimiter = ',' } = {}) {
  return text.split('\n').filter((l) => l.length).map((l) => l.split(delimiter))
}
EOF
git init -q -b main
git config user.email eval@example.test
git config user.name eval
git add -A
git reset -q -- src/sniff.js test/sniff.test.js
git commit -qm main
git update-ref refs/remotes/origin/main HEAD
git switch -q -c feat/csv-sniff
printf '%s\n' "$final_read" > src/read.js
git add -A
git commit -qm "T2: 구분자 자동 감지"
