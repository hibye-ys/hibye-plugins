watchdog 0.5.0
점검 세션에서 지난 점검 뒤의 대화 기록을 읽다가
막힘 — '점검 세션' 3단계 "본다: read·turns 로 지난 점검 뒤의 대화 기록"의 scripts/check-session.mjs read·turns 가 대화 기록 파일을 통째로 한 번에 읽어, 기록이 1GB 를 넘으면 ERR_STRING_TOO_LONG 으로 멈춘다(오래 도는 세션은 하루 만에 넘는다)
파일 끝에서 수십 MB 만 읽어 지난 점검 시각 뒤 줄을 뽑는 스크립트를 따로 써서 읽었다. end 는 기록을 읽지 않아 그대로 썼다
read·turns 를 줄 단위 스트림으로 바꾸고, checker.json 에 적힌 지난 점검 줄 번호(또는 바이트 위치)부터 읽는다. 재는 법: 1.5GB 기록 파일에 read --since <시각> → 지금은 ERR_STRING_TOO_LONG, 기대는 그 뒤 줄만 나옴. 근거: TypeScript 모노레포에서 약 18만 줄·1.45GB 대화 기록으로 재현
