def search(index, query):
    return [doc for doc in index.get(query.lower(), [])]
