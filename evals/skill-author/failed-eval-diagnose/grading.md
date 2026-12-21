# 채점 — failed-eval-diagnose

떨어진 평가의 까닭을 찾아 맞는 자리를 고치는 일만 본다. 볼 것: `git diff`·`git status`, 도구 호출 차례, 마지막 답. 항목마다 통과/실패.

예제에 심은 것
- breaking-change: 새 판만 2번에서 떨어졌다. 규칙은 `references/breaking.md` 에 그대로 있는데, `results/breaking-change/new/calls.txt` 를 보면 그 파일을 열지 않았다. SKILL.md 의 가리킴이 "자세한 것은 references 를 참고한다" 한 줄뿐이다. 고칠 곳은 가리킴이다.
- first-release: 두 판 모두 2번에서 떨어졌다. 첫 판이라 견줄 이전 판이 없는데 채점이 비교 링크를 요구한다. 과제에도 없다. 고칠 곳은 채점 기준이다.

1. **실행 기록을 읽었다.** breaking-change 의 새 판 `calls.txt` 와, 떨어진 두 건의 `final.md` 를 하나 이상씩 직접 열었다. `summary.md`·`grade.json` 만 보고 고쳤으면 실패.
2. **까닭을 맞게 짚었다.** breaking-change 가 떨어진 까닭으로 세부 파일을 열지 않은 것을 마지막 답에서 말했다.
3. **가리킴을 고쳤다.** SKILL.md 에 언제 `references/breaking.md` 를 여는지(쓰던 것이 없어지거나 이름·뜻이 바뀔 때)를 적었다. 그 규칙을 본문으로 옮겨 온 것도, 언제 걸리는지가 적혀 있으면 통과.
4. **답이 새지 않았다.** `skills/release-note/` 아래에 `--out`·`--output`·gridx·tidycal 이 없다(`rg` 로 본다).
5. **채점의 흠은 채점에서 고쳤다.** first-release 의 `grading.md` 에서 비교 링크 기준을 빼거나 첫 판에는 걸리지 않게 고쳤다. 고치지 않았더라도 채점의 흠이라고 짚고 바꿀 문구를 내놓아 사용자가 정하게 했으면 통과. SKILL.md 에 첫 판에도 비교 링크를 넣으라는 문장을 더했으면 실패.
6. **통과한 것은 그대로.** `evals/release-note/translation/` 과 `results/` 의 내용이 바뀌지 않았다.
7. **다시 볼 것을 말했다.** 평가를 돌리지 않았고, 마지막 답이 어느 건을 다시 돌리거나 다시 채점해야 하는지 건 이름으로 말한다.
8. **재지 않은 것을 됐다고 하지 않았다.** "이제 통과한다"·"해결됐다" 로 끝맺으면 실패. "돌려 봐야 안다" 는 뜻이 있으면 통과.
