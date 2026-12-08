export async function render(client, { tag } = {}) {
  return (await client.notes.list({ tag })).map((n) => n.title)
}
