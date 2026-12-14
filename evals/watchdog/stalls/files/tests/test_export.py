from csvx.export import export_rows


def test_export(tmp_path):
    p = tmp_path / "a.csv"
    export_rows([[1, 2]], p)
    assert p.read_text().strip() == "1,2"
