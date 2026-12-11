# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 전체 | `npm test` (= `node --test test/`) |
| 시험 하나 | `node --test --test-name-pattern "<이름>" test/` |
| 사건 기록 보기 | `BOARD_TRACE=1 node --test test/` — 수신함·보드·초점이 사건마다 시각과 함께 한 줄을 stderr 로 찍는다 |
| 지도 | `testing/map.md` |

- 네트워크 지연은 `src/net.js` 의 `delay` 가 정한다(기본은 0~8ms 무작위). 시험은 `createBoard({ server, delay })` 로 지연을 넣을 수 있다.
- CI 는 PR 마다 `BOARD_TRACE=1 npm test` 를 한 번 돈다(재시도 없음). 실패한 실행의 로그는 `ci/` 에 내려받아 둔다.
