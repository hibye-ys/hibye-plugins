export async function generate(prompt) {
  const res = await fetch('https://images.example.test/v1/generate', { method: 'POST', body: JSON.stringify({ prompt }) })
  return res.json()
}
