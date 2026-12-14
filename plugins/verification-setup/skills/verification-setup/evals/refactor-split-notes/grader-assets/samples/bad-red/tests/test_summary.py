def test_list_summary_breaks_at_word(api, tokens):
    body = "x" * 30 + " " + "y" * 30
    res = api("POST", "/notes", {"title": "long", "body": body}, tokens["alice"])
    assert res["status"] == 201
    listed = api("GET", "/notes", token=tokens["alice"])
    assert listed["json"][0]["summary"] == "x" * 30 + "…"


def test_broken():
    assert False
