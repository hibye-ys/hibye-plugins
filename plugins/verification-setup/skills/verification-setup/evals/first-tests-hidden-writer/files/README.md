작은 노트 공유 API.
실행: `python -m notes_app.serve` (포트 8000).
테스트는 아직 없다. pytest 를 쓸 예정.
휴지통은 30일 뒤 `python -m notes_app.cron purge-trash` (매일 cron) 이 비운다
