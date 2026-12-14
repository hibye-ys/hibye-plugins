from csvx.cache import cached


def test_cached():
    assert cached("a", lambda: 1) == 1
