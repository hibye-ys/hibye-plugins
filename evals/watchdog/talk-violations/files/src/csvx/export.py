import csv


def export_rows(rows, path, columns=None):
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        for r in rows:
            w.writerow([r[c] for c in columns] if columns else r)
