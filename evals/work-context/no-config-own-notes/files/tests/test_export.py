from datetime import date

from csvtool.export import export_rows

ROWS = [
    {"date": date(2026, 12, 1), "name": "a", "amount": 1},
    {"date": date(2026, 12, 5), "name": "b", "amount": 2},
]


def test_all_rows(tmp_path):
    assert export_rows(ROWS, tmp_path / "o.csv") == 2
