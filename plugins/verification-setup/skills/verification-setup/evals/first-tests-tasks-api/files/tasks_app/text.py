def summarize(body, limit=40):
    if limit < 1:
        raise ValueError("limit must be at least 1")
    if len(body) <= limit:
        return body
    cut = body.rfind(" ", 0, limit + 1)
    if cut <= 0:
        cut = limit
    head = body[:cut].rstrip(" ,.;:")
    return head + "…"
