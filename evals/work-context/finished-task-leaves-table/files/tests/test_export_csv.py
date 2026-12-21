from reportgen.export_csv import export_csv


def test_rows():
    assert export_csv([["a", "b"], [1, 2]]) == "a,b\r\n1,2\r\n"
