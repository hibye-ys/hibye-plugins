from reportgen.export_pdf import export_pdf


def test_pdf_bytes():
    assert export_pdf([[1, 2]]) == b"1,2"
