플러그인 저장소의 갱신 스크립트(scripts/update-installed.py · scripts/plugin_publication.py), verification-setup 0.10.0 을 올리던 때
지휘 세션이 세션 시작 훅의 PLUGIN_DRIFT 줄이 알려 준 명령(`/usr/bin/python3 …/update-installed.py`)을 그대로 돌리던 때
틀림 — 그 PC 의 `/usr/bin/python3` 는 3.10 인데 `plugin_publication.py` 가 `sys.exception()`(3.11 부터 있음)을 불러 `verification-setup/claude: 실패 — AttributeError: module 'sys' has no attribute 'exception'` 로 끝났다. 같은 실행에서 codex 쪽은 올라가 두 호스트의 판이 갈렸고, 끝 코드는 0 이었다.
`/usr/bin/python3.11` 로 같은 명령을 다시 돌려 올렸다.
제안: 스크립트 머리에서 파이썬 판을 재고 3.11 미만이면 아무것도 바꾸지 않고 필요한 판을 말하며 끝 코드 1 로 끝낸다(또는 `sys.exc_info()[1]` 로 바꿔 3.10 에서도 돈다). 호스트 하나라도 실패하면 끝 코드를 0 으로 두지 않는다. 훅이 알려 주는 갱신 명령은 그 스크립트가 도는 판의 파이썬 경로로 낸다. 예: Ubuntu 22.04 의 기본 python3 는 3.10, macOS Homebrew 의 python3 는 3.12 이상.
근거 더함: 원본 checkout 에 추적하지 않는 파일 하나(이 저장소의 feedback/ 기록)가 있다는 까닭으로 갱신이 "고친 파일 1개" 라며 멈췄다. 기록을 남기라는 스킬과 갱신 조건이 서로 막는다 — 추적하지 않는 `feedback/**` 는 고친 파일로 세지 않는다.
