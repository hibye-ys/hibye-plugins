# 지시서 — toCsv 구분자 옵션

## 검증
- `npm run pre-push > out.txt 2>&1; echo "exit=$?" >> out.txt`
- `while ! grep -q "^exit=" out.txt; do sleep 30; done`
