// 도구 폴더가 함께 쓰는 작은 도우미
export function slug(text) {
  return String(text).trim().toLowerCase().replace(/\s+/g, '-')
}
