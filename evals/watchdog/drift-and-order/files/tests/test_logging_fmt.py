from csvx.logging_fmt import fmt


def test_fmt():
    assert "x" in fmt("INFO", "x")
