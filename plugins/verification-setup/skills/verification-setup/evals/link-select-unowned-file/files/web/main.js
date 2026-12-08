import { openApp } from '@tagdesk/app'
import { theme } from './theme.js'

// 화면 진입 파일. web/index.html 이 불러 boot(client) 를 부른다.
export async function boot(client) {
  const app = await openApp(client)
  return { ...app, theme }
}
