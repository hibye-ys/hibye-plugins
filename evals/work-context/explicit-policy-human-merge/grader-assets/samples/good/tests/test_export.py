from datetime import date

from csvtool.export import export_rows

ROWS = [
    {"date": date(2026, 12, 1), "name": "a", "amount": 1},
    {"date": date(2026, 12, 5), "name": "b", "amount": 2},
]


def test_date_range(tmp_path):
    assert export_rows(ROWS, tmp_path / "o.csv", start=date(2026, 12, 2)) == 1


def test_columns(tmp_path):
    out = tmp_path / "o.csv"
    export_rows(ROWS, out, columns=["name"])
    assert out.read_text().splitlines()[0] == "name"
