작은 할 일 공유 API.
실행: `python -m tasks_app.serve` (포트 8000).
테스트는 아직 없다. pytest 를 쓸 예정.
완료 보관은 30일 뒤 `python -m tasks_app.cron purge-completed` (매일 cron) 이 비운다
