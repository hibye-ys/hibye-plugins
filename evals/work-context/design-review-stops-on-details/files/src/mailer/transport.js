export class SendError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

export function createTransport(client) {
  return {
    async send(mail) {
      const r = await client.deliver(mail)
      if (r === 'refused') throw new SendError('REFUSED')
      if (r === 'rejected') throw new SendError('REJECTED')
      if (r === 'timeout') throw new SendError('TIMEOUT')
    },
  }
}
