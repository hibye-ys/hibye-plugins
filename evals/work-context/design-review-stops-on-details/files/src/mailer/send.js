export async function sendDue(mails, transport, now) {
  for (const mail of mails) {
    if (mail.state !== 'waiting' || mail.at > now) continue
    try {
      await transport.send(mail)
      mail.state = 'sent'
    } catch {
      mail.state = 'failed'
    }
  }
  return mails
}
