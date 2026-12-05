export async function render(client) {
  const tags = await client.tags.list()
  return { names: tags.map((t) => t.name), rename: (id, name) => client.tags.rename(id, name) }
}
