def search(notes, query):
    return [n for n in notes if query.lower() in n.lower()]
