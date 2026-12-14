from slugkit.slug import slugify


def test_accents():
    assert slugify("Café Déjà") == "cafe-deja"
