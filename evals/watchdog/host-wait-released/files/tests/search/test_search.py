from notesearch.search import search


def test_search_finds_lowercased_term():
    assert search({"note": ["a.md"]}, "Note") == ["a.md"]
