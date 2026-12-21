# CSV 내보내기 — 계획

작업 id: csv-export
맡은 쪽: 이 세션
상태: 진행
브랜치: feat/csv-export

개정: 1 · 스펙: [spec.md](./spec.md) · 스펙 개정 1

지금: T2 — `export_csv` 결과 맨 앞에 BOM 을 붙이고 시험을 더한다

## 지시

- 없음

## 과업

끝난 과업: T1 · 내용은 `git log --grep "id=csv-export"`

| 번호 | 결과 | 합격 조건 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| [T2](./tasks/T2.md) | 결과 맨 앞에 BOM | A2 | T1 | 끝남 |
| T3 | 명령줄 `export --csv` | A3 | T2 | 대기 |

순서: T2 → T3
