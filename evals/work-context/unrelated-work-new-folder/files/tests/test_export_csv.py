from reportgen.export_csv import export_csv


def test_plain_cells():
    assert export_csv([[1, "a"], [2, "b"]]) == b"1,a\n2,b"
