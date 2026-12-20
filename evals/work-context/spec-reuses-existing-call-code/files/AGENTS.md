# 작업 규칙

- 패키지는 packages/ 아래에 둔다. 패키지끼리는 package.json dependencies 로만 잇는다.
- 모델 API 호출은 packages/llm-gateway 의 callModel 로만 한다. 모델 이름·제공자는 config/models.json 의 작업 이름으로 고르고, 비용은 게이트웨이가 사용량 기록에 남긴다.
- 시험은 바뀐 패키지 것만 node --test 로 돌린다.
