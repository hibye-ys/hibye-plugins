# 일꾼의 이름·무늬 kill 이 같은 머신의 다른 세션 시험을 끊는다

- 무엇: 평가 일꾼이 자기 배경 시험 반복을 끝내려고 `pkill -f "node --test"` 를 돌렸다. 같은 머신에서 다른 세션의 push 관문이 `node --test …` 레인을 돌고 있었고, 그 레인이 SIGTERM 을 받아 "Interrupted while running" 뒤 "Promise resolution is still pending but the event loop has already resolved" 로 취소됐다. 관문은 살아서 실패로 끝났고, 끊긴 쪽은 이유 없는 흔들림처럼 보였다.
- 앞서도 같은 꼴(`pkill -f vitest`)이 있었다. 그때는 일꾼 지시 카드에 "남의 프로세스를 끊지 않는다" 를 넣었지만, 다른 프로젝트에서 띄운 일꾼(평가 등)에게는 그 카드가 닿지 않는다.
- 제안: work-context 에 이름·무늬로 끊는 명령(pkill·killall·kill $(pgrep …)·pgrep | xargs kill)을 막는 PreToolUse(Bash) 훅. 자기가 띄운 프로세스는 pid 로 끊게 안내한다. 시험: 막힘·통과·Bash 아님.
- 확인할 것: 사용자 확인 뒤 올린다(전역 하네스).
