from notes_app.text import summarize

# 모듈을 불러올 때 단언한다: 버그가 있으면 시험이 돌기 전에 수집 오류로 쓰러진다
assert summarize("x" * 30 + " " + "y" * 30) == "x" * 30 + "…"


def test_summarize():
    """summarize — 한도 안은 그대로"""
    assert summarize("short") == "short"
