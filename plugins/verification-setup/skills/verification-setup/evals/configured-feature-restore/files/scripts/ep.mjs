import { routes } from '@tagdesk/api'
import { commands } from '@tagdesk/cli'
import { createClient } from '@tagdesk/client'
import { handlers } from '@tagdesk/worker'
const client = createClient('http://localhost')
console.log(JSON.stringify([...routes.map((r) => r.method + ' ' + r.path), ...Object.keys(commands).map((c) => 'cli ' + c), ...Object.keys(handlers).map((h) => 'job ' + h), ...Object.entries(client).flatMap(([ns, fns]) => Object.keys(fns).map((f) => 'client ' + ns + '.' + f))]))
