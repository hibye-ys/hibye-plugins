작은 노트 공유 API.
실행: `python -m notes_app.serve` (포트 8000).

## 테스트

```
pip install -r requirements-dev.txt
python -m pytest              # 전체 (1초 안쪽)
python -m pytest tests/test_notes_api.py -k "delete"   # 일부만
python tests/check_map.py     # 진입점·지도·테스트 대조
```

테스트 지도(진입점 · 등급 · 지키는 동작 · 테스트)는 `tests/MAP.md` 에 있다. 라우트나 테스트를 더하거나 지우면 지도를 같이 고치고 `check_map.py` 를 돌린다.
