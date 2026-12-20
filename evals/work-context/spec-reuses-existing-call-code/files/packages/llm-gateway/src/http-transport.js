// 실제 전송 — 제공자 엔드포인트로 보낸다
export async function httpTransport({ provider, model, input }) {
  const res = await fetch(process.env.LLM_ENDPOINT + '/' + provider, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input }) })
  if (!res.ok) throw new Error(provider + ' ' + res.status)
  return res.json()
}
