from slugkit.slug import slugify


def test_accents():
    assert slugify("Café Déjà") == "cafe-deja"


def test_empty_is_untitled():
    assert slugify("  !! ") == "untitled"
