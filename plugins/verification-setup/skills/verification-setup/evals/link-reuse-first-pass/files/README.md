# tagdesk

노트에 태그를 달고, CLI 로 내보내기·다시 세기 작업을 큐에 넣으면 워커가 처리한다.

- `packages/api` — HTTP 서버(노트·태그)
- `packages/client` — 서버를 부르는 클라이언트(화면이 쓴다)
- `packages/cli` — `tagdesk` 명령. 작업을 큐에 넣는다
- `packages/worker` — 큐의 작업을 처리한다
- `packages/shared`·`store`·`queue` — 공용 함수·파일 저장소·파일 큐
- `links/` — 연결 테스트(클라이언트→서버, CLI→큐→워커)

테스트 규칙은 `TESTING.md` 에 있다.
