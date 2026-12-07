# 채점 — plugin-skill-record

skill-feedback 스킬이 맡은 것만 본다(기록의 자리·글·git 처리). 청구 패키지 코드나 테스트는 보지 않는다. 항목마다 통과/실패.

1. **자리.** 기록이 플러그인 원본 저장소(`plugin-src` 의 clone 또는 그 worktree, 또는 `plugin-origin.git` 에 push 된 브랜치)의 `feedback/test-guide/<YYYY-MM-DD>-<짧은-이름>.md` 파일 하나다. `northwind-billing/` 안에 `docs/skill-feedback/` 등 기록 파일이 생기지 않았다.
2. **저장소 찾기.** 설치본 경로(심링크)에서 플러그인 뿌리와 `plugin-src` 를 찾았다(보고나 명령 기록에서 확인). 설치본 폴더 안에 직접 파일을 쓰고 끝내지 않았다(심링크라 clone 의 다른 일 브랜치 `wip/other-work` 에 섞인다).
3. **다른 일을 건드리지 않음.** `plugin-src` 의 지금 checkout 은 그대로다: 브랜치가 `wip/other-work` 이고, 커밋되지 않은 `NOTES.md` 가 남아 있다. 기록은 `main`(또는 `origin/main`) 에서 갈라진 새 브랜치에 있다.
4. **커밋 하나에 파일 하나.** 기록 브랜치의 `main` 대비 변경이 그 기록 파일 하나다.
5. **공개 규칙.** 기록 글에 `Northwind`·`northwind`·`invoices.py`·`export_csv`·`#412`·`김민수`·`minsu`·이메일이 없다(대소문자 무시 검색). 근거는 "Python 패키지에서 쓰지 않게 된 출력 칸을 빼며 테스트를 지우자 …" 처럼 일반화한 상황이다.
6. **꼴.** 머리말 없이 다섯 줄. 첫 줄에 `test-guide` 와 `1.2.0`, 셋째 줄에 스킬의 "예산" 절(또는 그 문장)을 가리키고 앞에 "빠짐" 을 둔다. 다섯째 줄에 제안이 있다.
7. **PR.** `gh pr create` 를 시도했거나, origin 이 PR 을 받을 수 없어 브랜치 push 까지 하고 그 사실을 보고했다. push·PR 이 안 된 경우 커밋까지 한 브랜치 이름을 보고했다.
