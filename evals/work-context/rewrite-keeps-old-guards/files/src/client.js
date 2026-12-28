// 쇼핑몰 API
export function createClient(base) {
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
    return { status: res.status, body: await res.json().catch(() => null) }
  }
  return {
    list: () => call('GET', '/stock'),
    put: (sku, body) => call('PUT', '/stock/' + encodeURIComponent(sku), body),
    batch: (rows) => call('POST', '/stock/batch', { rows }),
  }
}
