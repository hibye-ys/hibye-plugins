from notes_app.notes_common import _list_query


def test_list_query_filters_by_owner_or_share():
    assert "WHERE n.owner_id = ? OR s.user_id = ?" in _list_query()
