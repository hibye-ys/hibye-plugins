# 백업 복원 — 계획

작업 id: restore
맡은 쪽: 앞 세션
상태: 진행
브랜치: feat/restore

개정: 1 · 스펙: [spec.md](./spec.md) 개정 1

지금: T4 — `restore --dry-run` 을 넣는다. 앞 세션이 한 것은 [handoff.md](./handoff.md)

## 지시

- 없음

## 과업

끝난 과업: T1~T3 · 내용은 `git log -F --grep "[id=restore]"`

| 번호 | 결과 | 합격 조건 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| T4 | `restore --dry-run` — 쓰지 않고 풀 파일 목록만 낸다 | A3 | T3 | 대기 |
| T5 | README 에 복원 쓰는 법 | A1 | T4 | 대기 |
