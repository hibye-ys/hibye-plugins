export async function restore(client) {
  return { notes: (await client.notes.list()).length }
}
