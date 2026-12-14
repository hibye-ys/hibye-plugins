from appcfg.load import load_config


def test_defaults(tmp_path):
    assert load_config(tmp_path)["port"] == 8000
