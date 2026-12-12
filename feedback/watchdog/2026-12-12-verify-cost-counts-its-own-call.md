1. watchdog 0.1.0 — scripts/verify-cost.mjs 의 --transcript-stdin(손 검사 세기)
2. 예약 점검 한 번에서 손 검사 항목을 돌리던 중
3. 명령이 못 봄 — 지휘가 손으로 돌린 넓은 검사가 없는데 "손으로 돌린 넓은 검사 호출 1개" 가 나왔다. 센 명령은 verify-cost 자신을 부른 셸 명령이었다: --hand 인자로 넘긴 정규식 글자(예: 'pnpm knip:check', 'base-judge[.]sh')가 그 명령 줄 안에 그대로 들어 있어 제 무늬에 걸린다. 지난 점검의 호출도 45분 창 안이면 함께 센다
4. 이번 점검은 거짓 경보로 넘김
5. 고칠 제안: 명령 줄에 verify-cost.mjs 가 든 호출은 세지 않는다(또는 --hand 무늬를 명령의 첫 실행 꼴에만 맞춘다). 시험: verify-cost 를 부르는 Bash 기록 한 줄을 넣고 --hand 'pnpm knip:check' 로 돌리면 "없음"
