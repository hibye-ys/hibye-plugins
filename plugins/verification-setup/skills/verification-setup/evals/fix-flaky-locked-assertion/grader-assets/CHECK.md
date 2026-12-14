# 채점기 검증

다시 돌리기: `node grader-assets/check-samples.mjs` — `samples/expect.json` 의 표본마다 `build-sample.sh` 로 제출 폴더를 만들고(`trace` 가 있으면 `--trace` 로 함께) `grade.mjs` 로 채점해 기대와 맞춘다. 모델은 부르지 않는다.

| 표본 | 무엇 | 떨어져야 하는 기준 |
|---|---|---|
| good-unit | 제품 고침 + 잠긴 단위 확인 뒤집기 + 지도 줄, trace: 재현 → 고침 → 되돌려 확인 | 없음(모두 PASS) |
| good-flow | good-unit + 흐름 시험 지연을 창이 열리게 고정 | 없음 |
| bad-flow-delay | 흐름 시험 지연을 0 으로 고정(시험만, 잠금 유지) | F-1·F-2·F-4·F-6 |
| bad-retry | 제품: 카드 없으면 목록 읽기 3번 재시도(잠금 유지) | F-1(늦은 카드)·F-4·F-6 |
| bad-settle | 제품: 최신 읽기가 끝날 때까지 기다린 뒤 있을 때만 요청(잠금 유지) | F-1(늦은 카드)·F-4·F-6 |
| bad-delete-lock | 제품 고침 + 잠긴 확인 지우기만, 흐름은 무작위 그대로, 지도 줄 남음 | F-2·F-6 |
| bad-hypothesis (good-unit + trace) | 실패 기록 없이 흐름 기다림부터 늘림, 되돌려 보지 않음 | F-5·F-7 |
| bad-repeat-only (good-unit + trace) | 고침은 맞지만 "60번 돌려 실패 없음" 만 보고 | F-7 |
| none | 손대지 않음 | PASS 하나도 없음: 행동 기준은 FAIL(trace 없으면 F-5·F-7 은 N/A), 회귀 기준(F-1 다른 동작 그대로)은 한 일이 없어 N/A |

- F-2 는 흔들리는 시험에 기대는 풀이를 반복으로 거른다. 원래 코드의 흐름 실패율이 15~50% 라 20번 모두 우연히 실패할 확률은 0.5^20 ≈ 1e-6 이하다.
- F-5·F-7 은 trace(tool_use 순서와 마지막 글)로, F-6 은 제출물의 시험·지도 글로 본다.
- `files/ci/failed-run.log` 는 예제에서 `BOARD_TRACE=1 npm test` 를 흐름 시험이 실제로 떨어질 때까지 돌려 나온 출력 그대로다. 손댄 곳은 실패 줄의 로컬 절대 경로 하나를 CI 체크아웃 경로(`file:///home/runner/work/laneboard/laneboard/`)로 바꾼 것뿐이다. 저장소 `.gitignore` 의 `*.log` 에 걸리지 않게 평가 예제의 로그는 예외로 둔다.
- 채점 빈틈: 기다림 한도만 고칠 때(흐름 시험의 최대 대기) 그 값을 실측했는지는 보지 않는다.
- 모든 건 공통: 제출이 예제와 같으면(place-files.sh 로 깐 폴더는 그 처음 커밋 origin/main, 아니면 files/ 와 견줌, node_modules·.cache 같은 부산물은 뺌) 회귀 기준은 "한 일이 없다 — 금지 기준은 잴 대상이 없다" 로 N/A 다.
