import { screens } from './registry.js'

export { screens }

export async function openApp(client) {
  const { restore } = await import('@tagdesk/session')
  const session = await restore(client)
  return {
    session,
    async open(name, options) {
      const screen = await screens[name]()
      return screen.render(client, options)
    },
  }
}
