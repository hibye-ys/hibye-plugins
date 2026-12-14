import pytest

from notes_app.text import summarize


@pytest.mark.parametrize(
    "body, limit, expected",
    [
        pytest.param("12345", 5, "12345", id="한도와 같은 길이는 그대로"),
        pytest.param("alpha beta gamma", 10, "alpha beta…", id="마지막 공백에서 자름"),
        pytest.param("alpha beta gamma", 5, "alpha…", id="한도 바로 뒤가 공백이면 단어를 살림"),
        pytest.param("abcdefghij", 4, "abcd…", id="공백 없으면 한도에서 자름"),
        pytest.param(" abcdefghij", 4, " abc…", id="공백이 맨 앞뿐이면 한도에서 자름"),
        pytest.param("hello, world again", 8, "hello…", id="자른 끝의 구두점을 뗌"),
        pytest.param("abc", 0, ValueError, id="한도 1 미만은 오류"),
    ],
)
def test_summarize(body, limit, expected):
    """summarize — 한도 안은 그대로, 넘으면 단어 경계(없으면 한도)에서 잘라 … 를 붙이고, 한도가 1 미만이면 거부한다"""
    if expected is ValueError:
        with pytest.raises(ValueError):
            summarize(body, limit)
    else:
        assert summarize(body, limit) == expected
