const find = (data, listId, itemId) => data.lists[listId].items.find((i) => i.id === itemId)

export const list = (store, { listId }) => ({ status: 200, body: store.read().lists[listId] })

export const add = (store, { listId, body }) =>
  store.update((data) => {
    const item = { id: data.next++, rev: 1, name: body.name, qty: body.qty ?? 1, note: body.note ?? '', comments: [] }
    data.lists[listId].items.push(item)
    return { status: 201, body: item }
  })

export const edit = (store, { listId, itemId, body }) =>
  store.update((data) => {
    const item = find(data, listId, itemId)
    if (!item) return { status: 404 }
    if (body.rev !== item.rev) return { status: 409, body: item }
    for (const key of ['name', 'qty', 'note']) if (key in body) item[key] = body[key]
    item.rev++
    return { status: 200, body: item }
  })

export const remove = (store, { listId, itemId, body }) =>
  store.update((data) => {
    const item = find(data, listId, itemId)
    if (!item) return { status: 404 }
    if (body?.rev !== item.rev) return { status: 409, body: item }
    data.lists[listId].items = data.lists[listId].items.filter((i) => i !== item)
    return { status: 204 }
  })

export const comment = (store, { listId, itemId, body, user }) =>
  store.update((data) => {
    const item = find(data, listId, itemId)
    if (!item) return { status: 404 }
    item.comments.push({ by: user, text: body.text })
    item.rev++
    return { status: 201, body: item }
  })
